## Event source mappings

Services such as S3 and SNS push events to a function. A queue or a stream does not: something has to read it. That something is an **event source mapping**, a Lambda resource with its own **event pollers** that read items, group them into batches and invoke your function **synchronously** with each batch. Mappings serve SQS, Kinesis, DynamoDB streams, Amazon MQ, Apache Kafka (Amazon MSK or self-managed) and Amazon DocumentDB.

This difference decides where settings live:

- A push trigger is configured in the source service, and the function's **resource-based policy** lets that service invoke it.
- A mapping is configured in Lambda, and the function's **execution role** needs permission to read the source. For SQS, the managed policy `AWSLambdaSQSQueueExecutionRole` covers it, plus `kms:Decrypt` for an encrypted queue.

Mappings process every record **at least once**. Duplicates happen, so the code must be idempotent.

## Batching

Lambda invokes the function when the first of these is true:

1. The **batching window** (`MaximumBatchingWindowInSeconds`) ends. For SQS and streams the default is 0, meaning invoke as soon as records are available, and you can raise it to 300 seconds.
2. The **batch size** is reached. For SQS the default is 10. A standard queue allows up to 10,000, and anything above 10 also needs a window of at least 1 second.
3. The payload reaches **6 MB**, which you cannot change. Record metadata counts, so a batch can be smaller than the configured size.

A larger batch spreads the cost of an invocation over more records. The function timeout must be long enough for the whole batch, so slow records call for smaller batches. With a window and very little traffic, Lambda might wait up to 20 seconds even if the window is shorter.

The queue and the function must be in the same Region. They can be in different accounts.

## Visibility timeout

When Lambda receives a batch, the messages stay in the queue but are **hidden** for the queue's visibility timeout. If the function succeeds, Lambda deletes them. If it fails, they become visible again after the timeout and are delivered again. So in SQS the visibility timeout is also the retry delay.

The rules that follow from this:

- The visibility timeout must be **at least** the function timeout. Lambda rejects a mapping that breaks this when you create or update it. It does **not** check when you later raise the function timeout, so raise the queue's value first. Otherwise a message can reappear while it is still being processed.
- AWS recommends **six times** the function timeout, plus the batching window. The margin lets Lambda retry when the function is throttled.

## Failures and the dead-letter queue

A message that can never succeed (a malformed body, say) keeps coming back until the queue's retention period expires it. To get it out of the way, set a **redrive policy on the source queue**, with a dead-letter queue and a `maxReceiveCount`. A dead-letter queue receives nothing without that policy. After that many receives, SQS moves the message aside. AWS recommends a `maxReceiveCount` of at least 5, so that a few unlucky deliveries do not send good messages to the DLQ.

The DLQ here belongs to the **queue**. The function's own dead-letter queue and asynchronous destinations serve asynchronous invocation, which this is not.

## Partial batch responses

By default one failure fails the whole batch: every message returns to the queue, including the nine you processed correctly. They are then processed again.

The fix has two halves, and both are needed. First, turn on `ReportBatchItemFailures` on the mapping:

```bash
aws lambda update-event-source-mapping \
  --uuid a1b2c3d4-5678-90ab-cdef-11111EXAMPLE \
  --function-response-types "ReportBatchItemFailures"
```

Second, catch errors per message and return the IDs that failed. This is a sketch: `ship_order` stands for your own code.

```python
import json
import logging

logger = logging.getLogger()

def lambda_handler(event, context):
    failures = []
    for record in event["Records"]:
        try:
            # ship_order must be idempotent: a message can still be delivered twice.
            ship_order(json.loads(record["body"]))
        except Exception:
            logger.exception("message %s failed", record["messageId"])
            failures.append({"itemIdentifier": record["messageId"]})
    return {"batchItemFailures": failures}
```

Lambda deletes the messages not listed, and the listed ones become visible again after the visibility timeout. What Lambda reads from your response:

- **Complete success:** an empty or null list, or an empty or null response.
- **Complete failure:** invalid JSON, or an identifier that is empty, null, misnamed or not an ID in the batch.

An exception that escapes the handler, or a timeout, still fails the whole batch. A handler that catches everything and returns nothing is the opposite mistake: Lambda deletes messages that were never processed. The same happens to a handler that returns failed IDs while `ReportBatchItemFailures` is off: Lambda ignores the response, sees a successful invocation and deletes the whole batch.

The Powertools for AWS Lambda batch processor implements this logic for you, in Python, TypeScript, Java and .NET.

## Backoff

When an invocation fails with a code error or a timeout, Lambda slows down: it gradually reduces the concurrency given to the mapping. A response that lists failed items does **not** trigger this backoff. So if some failures are expected, report them in `batchItemFailures` instead of throwing, and the queue keeps flowing.

Throttling also causes backoff. Lambda keeps retrying the throttled message until the visibility timeout is exceeded, and then stops retrying that delivery. The message is not deleted: it becomes visible in the queue again and can be received again.

## Scaling a standard queue

Lambda starts with five batches processed concurrently. While messages remain, it adds up to 300 concurrent invocations per minute, up to 1,250 for one mapping (and it cannot exceed your account's concurrency).

That is a problem when something downstream, such as a database or a partner API, can take only so much. Two controls exist:

- **Maximum concurrency** (2 to 1,000) is set **on the mapping**. It caps how many function instances that one queue can drive. Each queue on a function can have its own value, and there is no extra charge.
- **Reserved concurrency** is set on the function and is covered in "Concurrency, scaling and throttling". As a brake for one queue it is blunt: once the function reaches the value, further invocations from the pollers are throttled.

They are independent. If you use both, make the reserved value at least the sum of the maximum concurrencies of the function's queues, or Lambda might throttle messages. With reserved concurrency, set at least five to reduce throttling errors.

In the other direction, **provisioned mode** keeps a minimum and maximum number of dedicated pollers ready for sudden spikes. It costs extra, scales faster, and cannot be combined with maximum concurrency.

## FIFO queues

A FIFO queue delivers the messages of one **message group ID** in order. Lambda keeps that order, and retries a failed message's group before it receives more of it. Concurrency is therefore limited by the number of message groups: six groups and a maximum concurrency of 10 give at most six concurrent invocations.

The batch size limit is 10 and there is no batching window, unless the mapping uses provisioned mode.

Partial batch responses need one change. If you carried on after a failure, later messages of the same group would be processed ahead of it. So **stop at the first failure** and return that message and all the unprocessed ones:

```python
# Same imports and logger as above; apply_update is your own code.
def lambda_handler(event, context):
    records = event["Records"]
    for index, record in enumerate(records):
        try:
            apply_update(json.loads(record["body"]))  # idempotent
        except Exception:
            logger.exception("message %s failed", record["messageId"])
            return {"batchItemFailures": [
                {"itemIdentifier": r["messageId"]} for r in records[index:]
            ]}
    return {"batchItemFailures": []}
```

## How the exam asks

- *"Successful messages are processed again when one fails."* Partial batch responses: the mapping setting **and** the returned IDs.
- *"A bad message keeps being retried."* A redrive policy and DLQ on the queue.
- *"Messages are processed twice while the function is still running."* The visibility timeout is too short for the function.
- *"The queue overwhelms a database."* Maximum concurrency on that mapping, especially when the function has other sources that must not be limited.

The traps:

- A function DLQ for SQS messages: wrong mechanism.
- Turning on `ReportBatchItemFailures` without changing the code, or the reverse.
- Raising the batch size to fix failures: more messages share each failure.

## Recap

- A mapping polls, batches and invokes synchronously, using the execution role.
- Success deletes messages; failure makes them visible again after the visibility timeout.
- Visibility timeout: six times the function timeout, plus the window. DLQ on the queue.
- Report failed IDs; in FIFO, stop at the first failure.
- Cap one queue with maximum concurrency.

## Sources

- [How Lambda processes records from stream and queue-based event sources](https://docs.aws.amazon.com/lambda/latest/dg/invocation-eventsourcemapping.html)
- [Using Lambda with Amazon SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html)
- [Creating and configuring an SQS event source mapping](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html)
- [Handling errors for an SQS event source](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html)
- [Scaling behavior for SQS event source mappings](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html)
- [Parameters for SQS event source mappings](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-parameters.html)
