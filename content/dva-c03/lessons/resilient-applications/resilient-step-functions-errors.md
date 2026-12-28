## Why move error handling into the workflow

When one Lambda function calls another service, then another, the retries, waits and cleanup all become code you write and test. **AWS Step Functions** moves that logic into the state machine definition: each step is a *state*, and you declare what to do when it fails.

By default, an error in any state fails the **whole execution**. Two fields change that. `Retry` tries the state again. `Catch` moves to another state. Both are available on `Task`, `Parallel` and `Map` states. There is no catcher for the execution as a whole. To react to a failed execution, the caller handles the error, or a parent workflow runs it as a child and catches it there. For Standard executions that time out, an EventBridge rule on `TIMED_OUT` events can start a handling action.

## Error names

Rules match errors by **name**, a case-sensitive string. A function can report its own names, such as an exception class. Names that start with `States.` are built in.

| Name | Meaning |
| --- | --- |
| `States.Timeout` | A task ran past its timeout or missed its heartbeat |
| `States.TaskFailed` | Wildcard for any error except `States.Timeout` |
| `States.ALL` | Wildcard for almost everything |
| `States.Permissions` | The task lacked the privileges it needed |

`States.ALL` has limits. It must be the only name in its rule, and that rule must be last. It does not catch `States.Runtime`, which covers problems such as applying a path to a null payload and always fails the execution. Nor does it catch `States.DataLimitExceeded`, raised when a payload exceeds the size quota, although you can name that one explicitly.

Lambda tasks have names of their own. Service-side problems appear as `Lambda.ServiceException`, `Lambda.AWSLambdaException`, `Lambda.SdkClientException` or `Lambda.ClientExecutionTimeoutException`, and throttling as `Lambda.TooManyRequestsException`. AWS recommends handling these transient service errors. A function that runs out of its own time may be reported as `Sandbox.Timedout`, and some unhandled runtime errors as `Lambda.Unknown`.

## Retry

`Retry` is an array of *retriers*, scanned in order.

| Field | Meaning | Default |
| --- | --- | --- |
| `IntervalSeconds` | Wait before the first retry | 1 |
| `MaxAttempts` | Number of **retries**; 0 means never | 3 |
| `BackoffRate` | Multiplier applied to each wait | 2.0 |
| `MaxDelaySeconds` | Upper limit for a wait | none |
| `JitterStrategy` | `FULL` or `NONE` | `NONE` |

Watch the difference from the SDKs. Here `MaxAttempts` counts retries, so 3 means up to four runs. In the SDK setting, max attempts includes the first request.

With an interval of 3, a rate of 2 and a maximum delay of 5, the waits are 3, 5 and 5 seconds instead of 3, 6 and 12. With `JitterStrategy` set to `FULL`, each wait is a random value between 0 and that figure. Jitter is off unless you ask for it, so many executions that fail together will also retry together.

A retrier's count belongs to it for the whole time the execution stays in that state. If errors alternate, each retrier keeps its own tally, and once one is used up the matching catcher takes over.
## Catch and the order of events

`Catch` is an array of *catchers*, each with `ErrorEquals` and `Next`. Step Functions applies the retriers **first**. Only when there is no matching retrier, or its attempts are exhausted, does it look for a matching catcher.

A retry runs the task again, and a service or client error does not prove that the first run did nothing. `ChargeCard` must therefore be idempotent, for example by using the order ID as the payment's idempotency key.

```json
"ChargeCard": {
  "Type": "Task",
  "Resource": "arn:aws:states:::lambda:invoke",
  "Parameters": { "FunctionName": "ChargeCard", "Payload.$": "$" },
  "TimeoutSeconds": 30,
  "Retry": [{
    "ErrorEquals": ["Lambda.ServiceException", "Lambda.AWSLambdaException",
                    "Lambda.SdkClientException", "Lambda.TooManyRequestsException",
                    "Lambda.ClientExecutionTimeoutException"],
    "IntervalSeconds": 2,
    "MaxAttempts": 3,
    "BackoffRate": 2,
    "JitterStrategy": "FULL"
  }],
  "Catch": [{
    "ErrorEquals": ["States.ALL"],
    "ResultPath": "$.error",
    "Next": "ReleaseStock"
  }],
  "End": true
}
```

The fragment uses JSONPath. `ResultPath` decides what the fallback state receives. Without it, the error output, which usually includes a `Cause`, **replaces** the input, and the fallback state no longer knows which order it is dealing with. With `"$.error"`, the original input is kept and the error is added beside it.

## When a task moves on

A task's `Resource` also sets how long the workflow waits.

- **Request Response**, the default, continues as soon as the service responds, even if a job it started is still running.
- **Run a Job** (`.sync`) waits for the job, such as an AWS Batch job, to complete.
- **Callback** (`.waitForTaskToken`) passes a task token and pauses until it comes back, which suits human approval or an external system. The worker calls `SendTaskSuccess` or `SendTaskFailure` with the token, and can call `SendTaskHeartbeat` to show it is alive.

Not every service supports all three.

## Timeouts and stuck tasks

A step can fail by never answering. `TimeoutSeconds` limits how long a task may run, and it ends in `States.Timeout`, which you can retry or catch. Request-response service calls have a default timeout. Activities and tasks that wait for a job (`.sync`) or for a callback (`.waitForTaskToken`) have **none**, so without one they can wait until the execution reaches its maximum duration.

For long work, add `HeartbeatSeconds`, set lower than the timeout. The worker sends heartbeats, and silence fails the task early. The documentation lists both `States.Timeout` and a separate `States.HeartbeatTimeout` name for this failure, so handle both if the difference matters to you.

A timeout stops Step Functions from waiting. It does not necessarily stop the work, which is one more reason for tasks to be idempotent.

## Parallel and Map

If any branch of a `Parallel` state fails without handling it, the whole state fails and the other branches are stopped. Lambda functions that are already running **continue** to the end, so cleanup that depends on them should wait. A `Retry` or `Catch` on the `Parallel` state covers the group.

`Map` runs steps for each item in a list. **Inline** mode supports up to 40 concurrent iterations within the parent's history. **Distributed** mode runs each as a child execution, up to 10,000 in parallel, for large datasets, and lets you set how many failed items are tolerated.

## Undoing completed steps

A `Catch` cannot roll back earlier steps. If the order was saved and stock reserved, and payment then fails, the workflow has to run **compensating** actions that reverse each completed step, in the saga orchestration pattern. Step Functions acts as the orchestrator. Compensations can be retried too, so they must be idempotent, and until they finish other readers may see the intermediate state.

Be careful with the step that failed. In the fragment above, a timeout from `ChargeCard` does not prove that no charge was made, so the compensation path should check the payment, and refund it if it exists, as well as releasing the stock.

## Size limits

Data passed between states is limited to 256 KiB. For anything larger, store it in Amazon S3 and pass a reference. An execution's history is limited to 25,000 entries, so split long work with a Distributed `Map` or by starting a new execution.

## Standard, Express and redrive

| | Standard | Express |
| --- | --- | --- |
| Longest run | One year | Five minutes |
| Execution | Exactly once | At least once (async), at most once (sync) |
| `.sync` and task tokens | Supported | Not supported |

"Exactly once" in Standard means a state is not run again unless your own `Retry` says so or you redrive the execution. Use it for payments and other actions that must not repeat by themselves, and Express for high-volume, short, idempotent work.

A failed Standard execution can be **redriven** within 14 days. It continues from the unsuccessful step with the same input, without rerunning successful steps, and retry counts start again. It uses the same definition, so a fix that changes the state machine needs a new execution. A redriven task can repeat its side effect. If a `Catch` led to a `Fail` state, redrive enters `Fail` again and fails again, so it does not go back to the step whose error was caught.

## How the exam asks

- *"Handle failures without writing retry code."* Use `Retry` and `Catch` in the state machine.
- *"Route one kind of failure to a notification or cleanup step."* A catcher with that error name, placed before any `States.ALL`.
- *"A workflow hangs waiting for a worker."* Add a timeout and a heartbeat.
- *"Resume after fixing a downstream outage, without repeating finished steps."* Redrive.

Traps:

- Expecting `Catch` to run before retries are exhausted.
- Relying on `States.ALL` to catch every error, or listing it first or beside other names.
- Forgetting that jitter defaults to `NONE`.
- Losing the input by omitting `ResultPath`.
- Choosing Express for a step that must never run twice.

## Recap

- Unhandled errors fail the execution; `Retry` runs before `Catch`.
- `MaxAttempts` counts retries; backoff is 2.0 by default and jitter is off.
- Set timeouts and heartbeats on long or callback tasks.
- Compensate completed steps yourself; redrive resumes a failed Standard execution.

## Sources

- [Handling errors in Step Functions workflows](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-error-handling.html)
- [Best practices for Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/sfn-best-practices.html)
- [Task workflow state](https://docs.aws.amazon.com/step-functions/latest/dg/state-task.html)
- [Service integration patterns](https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html)
- [Parallel workflow state](https://docs.aws.amazon.com/step-functions/latest/dg/state-parallel.html)
- [Map workflow state](https://docs.aws.amazon.com/step-functions/latest/dg/state-map.html)
- [Choosing workflow type](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)
- [Redriving executions](https://docs.aws.amazon.com/step-functions/latest/dg/redrive-executions.html)
- [Saga orchestration pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html)
