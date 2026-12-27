## Testing from the console

The quickest cloud test is in the Lambda console. You give the function a **test event** (any JSON input, `{}` if it needs none) and choose Test. Lambda invokes the function **synchronously** and shows the result. The console offers templates for many service integrations.

Remember what that invocation is. A function that normally receives events asynchronously, or through a queue, is here simply called and waited for. The run exercises the code, its role, memory and timeout, but not the trigger, the retries or the failure destinations described in "Lambda events and errors".

There are two kinds of saved event.

| | Private | Shareable |
|---|---|---|
| Visible to | Its creator | Users in the same account |
| Extra permissions | None | EventBridge schema registry actions |

You can save up to 10 private events per function, and an event you run without saving lasts only for the session. Shareable events are stored as schemas in an EventBridge schema registry named `lambda-testevent-schemas`, which you should not edit by hand. A user needs the registry permissions (actions such as `schemas:CreateSchema` and `schemas:DescribeSchema`) to see or change them, so "a colleague cannot see the shared events" is usually a permissions problem. Saving an edit overwrites the event for everyone. Deleting the function does **not** delete its shared event schemas.

## The same events from the command line

`sam remote test-event` manages shareable events: `list`, `get`, `put` and `delete`.

```bash
sam remote test-event get OrderFunction --stack-name shop-dev --name big-order --output-file big-order.json

# Upload a new version; without --force an existing name is not overwritten
sam remote test-event put OrderFunction --stack-name shop-dev --name big-order --file big-order.json --force
```

## Invoking deployed resources

`sam remote invoke` sends input to resources that are **already deployed**. You name a resource by ARN, by physical ID, or by logical ID together with `--stack-name`.

| Resource | What the command does |
|---|---|
| Lambda function | Invokes it and returns the response |
| SQS queue | Sends a message |
| Kinesis data stream | Puts a record |
| Step Functions state machine | Starts it and waits for the result |

```bash
sam remote invoke OrderFunction --stack-name shop-dev --test-event-name big-order
sam remote invoke OrderFunction --stack-name shop-dev --event-file events/order.json
sam remote invoke OrderQueue --stack-name shop-dev --event '{"orderId": "o-1"}'
```

Without an event, an empty one is sent. `--event` takes a string, `--event-file` takes a file or `-` for standard input, and `--output json` returns the full SDK response for scripts.

The `--parameter` option passes settings to the underlying SDK call. For example, `InvocationType="Event"` invokes a function asynchronously, which is how you exercise asynchronous behavior.

The queue row matters for event-driven testing. Invoking the *function* with an SQS-shaped event tests the code. Sending a message to the *queue* tests the event source mapping, the role's permission to read the queue, and the code.

### Reading the result

What comes back depends on the resource. A function returns its response. A queue returns a message ID and a checksum of the body, a stream returns a shard ID and sequence number, and a state machine returns the output of its last step. For the queue and the stream, that reply only confirms that the data was accepted, not that anything processed it.

For a function with the default text output, the runtime output, including logs, goes to `stderr` and the payload to `stdout`, so a script can separate them just as with a local invocation. With `--output json`, the whole response goes to `stdout`, including the status code, the executed version and the encoded log result. If the function is configured for response streaming, the CLI detects it and prints the stream as it arrives.

To find physical IDs after a deployment, use `sam list resources --stack-name shop-dev`. Options you type repeatedly, such as the stack name, can live in the project's `samconfig.toml`.

## Keeping the cloud copy current with sam sync

Deploying after every small edit is slow. `sam sync` shortens the loop.

```bash
sam sync --watch --stack-name shop-dev
sam sync --code --watch --stack-name shop-dev   # code changes only
```

With `--watch` it builds, deploys, then keeps watching your files. Where a resource supports a direct service API, such as updating function code, it uses that and finishes quickly. Otherwise it runs a CloudFormation deployment. `--code` limits the sync to code, and `--resource-id` narrows it to one function or layer. With `--no-watch`, the command does not keep watching: it performs a one-time CloudFormation deployment, grouping what `sam build` and `sam deploy` do.

The speed has a price: direct API updates bypass CloudFormation, so the stack **drifts** from its template. The command is for development stacks only. For production use `sam deploy` or a CI/CD pipeline. A sync also runs the project's build scripts on your machine and deploys with your credentials, so use it only on code you wrote or reviewed.

## Testing event-driven flows

With a synchronous call, the response tells you what happened. With a queue, a bucket or an event bus, the sender gets an acknowledgement and the work happens later. The test must look for the **side effect** downstream: an item in a table, an object in a bucket, a message on an output queue.

Structure it as *arrange, act, assert*. Create isolated resources or a unique identifier, send the input, then wait for the effect with a deadline.

```python
import json, os, time, uuid
import boto3

sqs = boto3.client("sqs")
table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])

def test_order_is_processed():
    order_id = f"test-{uuid.uuid4()}"  # unique, so parallel runs never read each other's result
    sqs.send_message(QueueUrl=os.environ["QUEUE_URL"],
                     MessageBody=json.dumps({"orderId": order_id}))

    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        item = table.get_item(Key={"orderId": order_id}, ConsistentRead=True).get("Item")
        if item and item.get("status") == "DONE":
            break
        time.sleep(2)
    else:
        raise AssertionError("order was not processed within 60 seconds")

    table.delete_item(Key={"orderId": order_id})
```

A single fixed sleep would either be flaky or slow; polling returns as soon as the effect appears. This test can catch faults that no local run shows:

- the execution role lacks `sqs:ReceiveMessage` or `sqs:GetQueueAttributes`, so messages never reach the function;
- the role cannot write to the table;
- the environment variables point at the wrong resource.

It does **not** catch everything, because it stops at the first `DONE`.

- A role without `sqs:DeleteMessage` still lets the item be written. Lambda deletes a batch after the function succeeds, so the undeleted message becomes visible again after the visibility timeout and is processed again.
- A visibility timeout that is too low also causes repeated invocations.

Detecting either needs more: something observable that counts processing (for example, a counter the function increments atomically), and an assertion made after the visibility timeout has passed. To provoke the timeout problem, the run must also take longer than the timeout. A single fast message may never do so.

A hand-made sample event has its own trap. One larger than SQS allows makes a local test meaningless, because such a message could never arrive.

For an HTTP application the equivalent is a test that reads the stack outputs for the API URL, sends a request and checks the response. Run such tests from a laptop or from the CI pipeline, against a test stack, before promoting the change.

## How the exam asks

- *"Share test events with the team"*: shareable test events, plus the schema registry permissions.
- *"Invoke the deployed function from the terminal with a saved event"*: `sam remote invoke --test-event-name`.
- *"See code changes in the cloud quickly while developing"*: `sam sync --watch`.
- *"Build and deploy once through CloudFormation, without watching"*: `sam sync --no-watch`.
- *"Verify the whole queue-to-database path"*: send to the deployed queue and poll for the result.

The traps:

- Using `sam remote invoke` before deploying; it needs deployed resources.
- Using `sam sync` against production and creating drift.
- Treating a console test of an asynchronous function as a test of its retries.
- Asserting on the response of the send call. A message ID only says the queue accepted it.

## Recap

- Console tests are synchronous; events are private or shareable.
- Shareable events live in an EventBridge schema registry and can be managed with `sam remote test-event`.
- `sam remote invoke` reaches deployed functions, queues, streams and state machines.
- `sam sync` is a fast development loop that causes drift.
- Asynchronous flows are tested by polling for side effects with a unique ID and a deadline.

## Sources

- [Testing Lambda functions in the console](https://docs.aws.amazon.com/lambda/latest/dg/testing-functions.html)
- [Introduction to cloud testing with sam remote test-event](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-remote-test-event.html)
- [Introduction to testing in the cloud with sam remote invoke](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-remote-invoke.html)
- [Introduction to using sam sync](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-sync.html)
- [How to test serverless functions and applications](https://docs.aws.amazon.com/lambda/latest/dg/testing-guide.html)
