## When order and duplicates matter

A standard queue may repeat a message and may reorder two of them. Often that is fine: resizing images in any order gives the same images. It is not fine when "cancel order" can overtake "create order", or when a producer that retries a send must not create a second charge.

A **FIFO queue** is for those cases. It has the capabilities of a standard queue and adds two:

- **Ordering:** messages are received in the order they were sent, within a message group.
- **Deduplication:** a send that is retried does not put a second copy in the queue.

The cost is throughput. A standard queue's call rate is nearly unlimited; a FIFO queue has a quota.

## Message groups: the unit of order

Every message sent to a FIFO queue needs a **message group ID**. A send without one fails. Order is kept **within a group only**. Messages in different groups can be processed in any order relative to each other, and at the same time.

While a consumer holds messages from a group, SQS returns no more from that group until they are deleted or their visibility timeout expires. That rule is what preserves order, and it has consequences you should be able to reason out:

- **One group for everything** gives a single strict sequence, and only one consumer can make progress at a time.
- **One group per entity** (order ID, customer ID) keeps each entity's history in order while different entities run in parallel. This is the usual design.
- **A slow or failing message holds up its own group**, not the others.

Adding consumers helps only if there are more groups to hand out. There is no quota on the number of groups in a queue.

A single receive can return several messages of one group, up to 10, already in order. SQS tries to fill the batch from one group and may add messages from others. You cannot ask for a particular group. Process each group's messages in the order given, and if one fails, do not carry on to later messages of that group. How to report that from a Lambda function is in "Consuming SQS queues".

With several producers writing to the same group, order is the order in which the messages **arrive** at SQS, not the order in which the producers created them. A group per producer keeps each producer's own order, with no order between producers. For one sequence across producers, send them to a single group and coordinate the send order in the application.

## Deduplication on send

Each FIFO message has a **message deduplication ID**. If the same ID is sent again within the **5-minute deduplication interval**, SQS does not add a duplicate. This covers the classic case: `SendMessage` succeeded, the response was lost, and the producer retries.

There are two ways to provide the ID:

| Method | ID comes from | Use when |
|---|---|---|
| Explicit | Your `MessageDeduplicationId` | You have a stable ID for the event |
| Content-based | SHA-256 hash of the body | Identical bodies mean identical events |

Content-based deduplication hashes the **body and not the message attributes**. That cuts both ways. Two messages with the same body that differ only in an attribute are treated as duplicates. Two sends of the same business event whose bodies differ, for example because each carries the current time, are treated as different.

With an explicit ID, derive it from the event itself, so that a retry produces the same value:

```python
import json
import boto3

sqs = boto3.client("sqs")

def publish_order_event(queue_url, event):
    sqs.send_message(
        QueueUrl=queue_url,
        MessageBody=json.dumps(event),
        MessageGroupId=event["orderId"],          # order is kept per order
        MessageDeduplicationId=event["eventId"],  # same value on every retry
    )
```

Generating a new random ID inside this function would make every retry look like a new message.

## What "exactly once" does not cover

"Exactly-once processing" means SQS does not introduce duplicates into the queue. It does not mean your side effect happens once:

- A consumer that does the work but fails to delete the message before the visibility timeout expires receives it **again**.
- A producer that retries **after** the 5-minute interval creates a second message.

So keep consumers idempotent whenever repeating the effect would be wrong. Extending the visibility timeout for long work applies here just as for standard queues, and while the message stays hidden its group waits.

## Throughput

Without high throughput mode, each partition of a FIFO queue handles 300 API calls per second for each of `SendMessage`, `ReceiveMessage` and `DeleteMessage`. A batch carries up to 10 messages, so batching reaches 3,000 messages per second.

If that is not enough:

1. **Batch** requests.
2. **Enable high throughput mode**, which raises the quota; the ceiling depends on the Region.
3. **Spread work over many group IDs**, so messages are distributed and processed in parallel.

Moving to a standard queue raises throughput too, but gives up order, so it only answers a question that no longer requires it.

## Delays and dead-letter queues

A FIFO queue can have a queue-level delay, with one difference from a standard queue: changing it **is retroactive** and affects messages already waiting.

Dead-letter queues involve a real trade. A message that keeps failing blocks its group. Moving it to a DLQ unblocks the group, but later messages are then processed **before** the failed one, which breaks the exact order. The documentation advises against a DLQ when that order must never be broken, such as a list of edits where each one depends on the previous.

Two more differences from standard queues:

- A message moved to a FIFO DLQ has its enqueue timestamp **reset**, so it gets the DLQ's full retention period.
- A FIFO DLQ redrives only to a FIFO queue. Redriven messages interleave with new ones according to when the destination receives them, so redrive does not restore the original sequence.

## Message groups on standard queues

You may also set a message group ID on a **standard** queue. It does not give the strict ordering of a FIFO queue. It turns on a different feature, **fair queues**. If the requirement is strict order, the answer is still a FIFO queue.

Fan-out with ordering needs a FIFO topic in front of the queues, which the next lesson covers.

## How the exam asks

- *"Updates for one customer must be applied in order, and customers must be processed in parallel."* A FIFO queue with the customer ID as message group ID.
- *"The producer retries on timeouts and duplicates appear."* A FIFO queue with a deduplication ID that stays the same across retries.
- *"The FIFO queue is slow although many consumers are running."* Too few message groups.
- *"FIFO throughput is too low and order still matters."* Batching, high throughput mode, more groups.

The traps:

- One constant group ID, then adding consumers: they cannot run that group in parallel.
- A random deduplication ID per attempt.
- Content-based deduplication with a timestamp in the body.
- Assuming FIFO makes consumers safe without idempotency.
- Turning on a standard queue's message group ID to get ordering.

## Recap

- FIFO needs a message group ID; order holds within a group.
- Parallelism comes from the number of groups.
- Deduplication covers sends within 5 minutes, by explicit ID or body hash.
- An undeleted message is still redelivered.
- A DLQ on a FIFO queue frees the group at the price of strict order.

## Sources

- [Amazon SQS FIFO queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-fifo-queues.html)
- [FIFO queue delivery logic in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-understanding-logic.html)
- [Exactly-once processing in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html)
- [Using the message group ID with Amazon SQS FIFO Queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/using-messagegroupid-property.html)
- [Amazon SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html)
- [Amazon SQS delay queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-delay-queues.html)
- [Using dead-letter queues in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html)
- [Configuring a dead-letter queue redrive](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-configure-dead-letter-queue-redrive.html)
