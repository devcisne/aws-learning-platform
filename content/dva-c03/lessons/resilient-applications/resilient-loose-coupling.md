## Tight and loose coupling

Two components are **tightly coupled** when one cannot do its job unless the other is working right now. The usual sign is a chain of synchronous calls: a checkout service calls payment, which calls inventory, which calls shipping, and the customer waits for all of them. A slow or failing link slows or fails the whole chain, and timeouts cascade back to the user.

In a **loosely coupled** design, the producer hands work to an intermediary and carries on. The consumer takes it when it can. A queue or a topic in the middle absorbs a consumer's slowness, lets each side scale and fail on its own, and lets you replace one without changing the other.

## Synchronous or asynchronous

Choose synchronous when the caller needs the answer to continue, such as checking a password or showing a price. Choose asynchronous when the work can finish later, such as sending a receipt or resizing an image. The price of asynchronous work is that results are **eventually** consistent: there is a delay between publishing and processing, and if the caller needs a response you have to design a way to deliver it.

| Need | Typical choice |
| --- | --- |
| Buffer work for one group of consumers | Amazon SQS queue |
| Send each event to several subscribers | Amazon SNS topic |
| Route events from many producers by content | Amazon EventBridge |
| Coordinate ordered steps with error handling | AWS Step Functions |

A queue keeps a message until a consumer deletes it or the retention period ends. A topic pushes each message to every subscription, unless that subscription filters it out, and a publisher does not know whether anyone is listening. Putting an SQS queue behind each SNS subscription (**fanout**) means a consumer that is offline does not lose messages. The messaging services themselves are taught in the SQS, SNS and EventBridge topic.

## What a queue does not solve

Moving to asynchronous processing changes where failures show up; it does not remove them.

- **Duplicates.** Standard queues deliver at least once, so consumers must be idempotent.
- **Ordering.** Standard delivery does not promise order. FIFO queues and topics exist for that.
- **Poison messages.** A message that always fails keeps coming back until the retention period ends, and is then deleted. A **dead-letter queue** takes it after a set number of receives, the `maxReceiveCount`, so you can inspect it and later move it back. Set the count high enough to allow real retries: with a value of 1, a single failed receive moves the message. On a standard queue a moved message keeps its original enqueue time, so give the dead-letter queue a longer retention period than the source queue.
- **Backlog.** The producer can outrun the consumer. Watch the age of the oldest message.

## Circuit breaker

Retries suit short faults. When a dependency is down for minutes, retrying makes things worse: every request waits through timeouts, holds threads and connections, and adds traffic to the failing service. A **circuit breaker** sits between caller and callee and stops the calls.

1. **Closed.** Calls pass through. Failures and timeouts are tracked.
2. **Open.** Once failures pass a threshold, calls are not sent. The caller gets an immediate failure.
3. **Trying again.** After a period, calls are allowed through to test the dependency. Success closes the circuit.

The breaker complements retries: retry inside a closed circuit, and open it when retries keep failing. AWS shows one implementation with a Step Functions Express workflow and a DynamoDB table that records degraded services with an expiry time. In application code, the same idea looks like this:

```python
import time
import boto3
from botocore.exceptions import ClientError

table = boto3.resource("dynamodb").Table("CircuitStatus")
OPEN_SECONDS = 60

def is_open(name):
    item = table.get_item(Key={"ServiceName": name}, ConsistentRead=True).get("Item")
    # TTL deletes expired items late, so compare the time yourself.
    return item is not None and item["OpenUntil"] > int(time.time())

def open_circuit(name):
    now = int(time.time())
    try:
        table.put_item(
            Item={"ServiceName": name, "OpenUntil": now + OPEN_SECONDS},
            # Later failures must not keep pushing the expiry forward.
            ConditionExpression="attribute_not_exists(ServiceName) OR OpenUntil <= :now",
            ExpressionAttributeValues={":now": now},
        )
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
```

The caller checks `is_open` first, and calls `open_circuit` when the call has failed after its retries. Keeping the state in a shared table matters because many execution environments must agree. The condition handles concurrency: if many callers fail at once, the first sets the expiry and the rest leave it alone. In this simple version, every waiting caller tries again as soon as the period ends; it does not send a single probe.

## Graceful degradation

Failing fast is only useful if you decide what happens next. **Graceful degradation** means the application keeps doing what it can without the broken part. Which fallback is right depends on the business, not on an AWS setting. For example, a product page might leave out its recommendations, or an order might be accepted and its follow-up work put on a queue for later. In Step Functions, a `Catch` that leads to a fallback state is the built-in place to put that choice.

Degrade only what you can honestly do without. Reporting success for a payment that never happened is not degradation.

## Keeping data and events consistent

Asynchronous designs often need to change a database **and** announce the change. Doing these as two separate calls is a **dual write**, and either half can fail alone:

- the database is updated, then the process dies before sending, so consumers never learn of the change;
- the message is sent, then the database write fails, so consumers act on something that did not happen.

Retrying inside the function does not close the gap, because a crash ends the function along with its retries. The **transactional outbox** pattern makes the change and the record of the event one atomic write, and publishes from that record afterwards.

- With a relational database, write the business row and a row in an outbox table in the same transaction. A separate process reads the outbox, sends to SQS and removes what was sent.
- With DynamoDB, enable **DynamoDB Streams** on the table. The stream captures item changes, and a Lambda function reads it and sends the event to SQS. No second table is needed. Stream records are removed after 24 hours, so a publisher that keeps failing for longer loses events; alert on its failures.

The publisher can send an event more than once, so consumers must still be idempotent. Preserve the order of events where it matters.

When one business action spans several services with their own databases, there is no shared transaction. The saga pattern, covered in the previous lesson, runs compensating actions when a later step fails.

## How the exam asks

- *"A spike overwhelms the backend and requests are lost."* Put an SQS queue in front of it and process at a sustainable rate.
- *"Add another consumer of the same event without changing the producer."* Publish to SNS or EventBridge instead of calling each service.
- *"A dependency is down and callers pile up waiting."* Circuit breaker: fail immediately, test again later.
- *"The record was saved but the notification was never sent."* Outbox, using DynamoDB Streams if the data is in DynamoDB.

Traps:

- Adding retries or longer timeouts to a dependency that is down for a long time.
- Calling a chain of services synchronously and calling it decoupled because each is a separate service.
- Sending a message before the database commit succeeds.
- Assuming a queue removes duplicates or preserves order.
- Using a dead-letter queue on a FIFO queue when exact order must be kept.

## Recap

- Decouple with a queue, topic or event bus when the caller does not need the answer now.
- Asynchronous work brings eventual consistency, duplicates and backlog.
- Retries handle short faults; a circuit breaker handles long ones.
- Decide the fallback for each optional dependency.
- Avoid dual writes with an outbox or a change stream.

## Sources

- [Publish-subscribe pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/publish-subscribe.html)
- [What is Amazon SQS?](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html)
- [Using dead-letter queues in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html)
- [Change data capture for DynamoDB Streams](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Streams.html)
- [Circuit breaker pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html)
- [Time to Live in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)
- [Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html)
- [Saga orchestration pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html)
