## Who is waiting for the answer

Every question about errors in Lambda starts with another one: who invoked the function, and are they waiting? The same exception in the same code leads to a retry, a discarded event or an error on someone's screen depending on the answer.

There are three ways an event reaches a function:

| Invocation | Who calls | Who handles a function error |
|---|---|---|
| Synchronous | A client or service that waits | The caller |
| Asynchronous | A caller that hands the event over | Lambda, through its queue |
| Event source mapping | A Lambda poller reading a queue or stream | The mapping and the source |

This lesson covers the first two. Event source mappings have the next two lessons.

## Synchronous invocation

The caller sends the event, Lambda runs the function and waits, and the response goes back to the caller together with details such as the version that ran. It is the default behavior of the CLI command `invoke`:

```bash
aws lambda invoke --function-name checkout \
  --cli-binary-format raw-in-base64-out \
  --payload '{"orderId": "A-1001"}' response.json
```

**A status code of 200 does not mean your code succeeded.** It means Lambda was able to run the function. If the function threw an error, the status is still 200 and the response body carries the error object. If Lambda could not run the function at all, for example because the payload is not valid JSON, you get an error from the API call itself. Code that checks only the status code treats failed orders as successful ones.

Lambda does **not** retry a function error for a direct synchronous caller. You decide what happens: invoke again, put the event in a queue to inspect later, or give up. Remember that the function might have run completely, partially or not at all, so a retry needs code that tolerates processing the same event twice (see "Writing a function" in the Lambda functions topic).

The AWS CLI and SDKs do retry on their own, on client timeouts, throttling and service errors. That is a property of the client, not of Lambda. A retry after a client timeout can run the function twice, because the first execution might still be running or might already have finished.

When a service is the synchronous caller, the service decides. API Gateway, for example, relays the error to the requester. Amazon S3 batch operations retry when the function returns a `TemporaryFailure` response code.

A synchronous call keeps a connection open, so long functions need the client's read timeout set higher than the function timeout, with TCP keep-alive on. Some AWS services stop waiting sooner than the function timeout. With a buffered response, the usual kind, a synchronous request and its response can each be up to 6 MB; streamed responses can be larger.

## Asynchronous invocation

The caller hands Lambda the event and does not wait for the result. Lambda places it in an internal queue, answers immediately with status **202**, and a separate process reads the queue and invokes the function. Amazon S3 and Amazon SNS invoke this way. You ask for it with `InvocationType` set to `Event`:

```bash
aws lambda invoke --function-name checkout \
  --invocation-type Event \
  --cli-binary-format raw-in-base64-out \
  --payload '{"orderId": "A-1001"}' response.json
```

The 202 says the event was accepted, nothing more. The output file contains no result. The payload limit is smaller than for synchronous calls: 1 MB.

## Retries: two kinds of failure

Because the caller has gone, Lambda manages the retries, and it treats two situations differently.

**Function errors** are errors returned by your code or by the runtime, including timeouts. By default Lambda tries two more times, waiting one minute before the second attempt and two minutes before the third.

**Throttling (429) and system errors (500-series)** mean the function never got a fair chance to run. Lambda returns the event to the queue and keeps trying for up to 6 hours by default, with intervals that start at 1 second and grow exponentially to a maximum of 5 minutes. When the queue is long, Lambda also slows the rate at which it reads from it.

Two settings control this, and they can be set on a function, a version or an alias:

- **Maximum retry attempts**, 0 to 2: how many retries follow a function error.
- **Maximum event age**, up to 6 hours: how long an event may stay in the queue before it is discarded.

```bash
aws lambda put-function-event-invoke-config \
  --function-name checkout \
  --maximum-retry-attempts 0 \
  --maximum-event-age-in-seconds 3600
```

As written, this configures `$LATEST`. For an alias or a version, add `--qualifier`, for example `--qualifier prod`. The command overwrites the whole configuration. Use `update-function-event-invoke-config` to change one setting and keep the others.

Set retries to 0 when running twice does harm and the code cannot yet guard against it. Lower the event age when a late result is worthless. Neither gives you exactly-once processing: the internal queue is eventually consistent, so a function can receive the same event more than once even when it returned no error. Events can also age out, or be removed from the queue without reaching the function, when the function cannot keep up.

## Keeping what failed

An event that fails all attempts, or exceeds the maximum age, is discarded. Unless you configure somewhere for it to go, it is gone. There are two mechanisms.

### Destinations

A destination receives a JSON **invocation record**: the original payload, the response or error, the condition (such as `RetriesExhausted`) and the approximate number of attempts. You can set separate destinations for **success** and for **failure**.

Targets are a standard SQS queue, a standard SNS topic, a Lambda function, an EventBridge event bus, and, for failures only, an S3 bucket. FIFO queues and FIFO topics are not supported.

```bash
aws lambda update-function-event-invoke-config \
  --function-name checkout \
  --destination-config '{"OnFailure": {"Destination": "arn:aws:sqs:us-east-1:123456789012:checkout-failures"}}'
```

The function's **execution role** needs permission to write to the target, such as `sqs:SendMessage` or `events:PutEvents`. If delivery fails (no permission, unsupported target, record too large), Lambda emits the `DestinationDeliveryFailures` metric. Size matters for SNS, whose limit is 256 KB: a large payload plus metadata may not fit, so prefer SQS or S3 for large events.

### Dead-letter queues

The older mechanism. A dead-letter queue (DLQ) is a standard SQS queue or standard SNS topic that receives discarded events.

| | On-failure destination | Dead-letter queue |
|---|---|---|
| Content | Event plus response details | The event, with error attributes |
| Targets | Five kinds | SQS or SNS |
| Set on | Function, version or alias | Function |

A DLQ message is the event as it was, with attributes `RequestID`, `ErrorCode` and `ErrorMessage` (the first 1 KB). If Lambda cannot deliver to it, the event is deleted and the `DeadLetterErrors` metric is emitted. Choose SQS when one consumer will handle the failures, and SNS when several must be told.

To reprocess events from a DLQ queue, attach it as an event source of a function, or read the messages yourself.

A function's DLQ applies to **its asynchronous queue only**. When a function reads from your own SQS queue, the dead-letter queue belongs on that queue, as the next lesson explains.

## Stopping an asynchronous function

Setting **reserved concurrency to 0** is a special case. For an asynchronously invoked function, Lambda then sends new events to the DLQ or on-failure destination without any retries. To process those events later, you read them from that target, so configure one first.

## How the exam asks

- *"Send the details of failed events, including the error response, somewhere."* An on-failure destination. A DLQ carries the event but not the response.
- *"Route successful results to the next step without code."* An on-success destination. A DLQ has no success side.
- *"Do not retry"* or *"discard events older than N minutes."* The asynchronous invocation settings, not the function timeout.
- *"The caller received 200 but the work did not happen."* A synchronous function error: inspect the response body.
- *"Events are missing during a traffic peak."* Throttled events wait in the queue and can age out. Look at concurrency and at where discarded events go.

The traps:

- Expecting Lambda to retry a failed synchronous call. The caller owns that.
- Expecting maximum retry attempts to limit throttling retries. It counts retries after function errors; event age bounds how long an event waits.
- Choosing a FIFO queue as a DLQ or destination.
- Forgetting that the execution role, not the function's resource-based policy, must allow the delivery.

## Recap

- Synchronous: the caller waits and owns error handling. 200 can still contain a function error.
- Asynchronous: 202, an internal queue, two retries for function errors, longer retries for throttles and system errors.
- Retry attempts (0 to 2) and event age (up to 6 hours) are configurable.
- Destinations carry context and cover success and failure; a DLQ carries the failed event.
- Events can arrive more than once, so write idempotent code.

## Sources

- [Invoke a Lambda function synchronously](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html)
- [Invoking a Lambda function asynchronously](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async.html)
- [Error handling for asynchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)
- [Configuring error handling settings](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-configuring.html)
- [Capturing records of asynchronous invocations](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html)
- [Understanding retry behavior](https://docs.aws.amazon.com/lambda/latest/dg/invocation-retries.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
