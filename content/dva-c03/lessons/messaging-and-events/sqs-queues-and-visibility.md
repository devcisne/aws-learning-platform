## Why put a queue in the middle

Two components are **tightly coupled** when one has to be up, and fast enough, for the other to make progress. A web tier that calls an image service and waits for the answer inherits its outages and its speed. A burst of uploads becomes a burst of calls, whether or not the image service can take it.

A queue breaks that link. The **producer** sends a message and carries on. A **consumer** takes messages when it has capacity. The two do not have to be available at the same time, each can scale on its own, and a spike turns into a backlog instead of errors. The price is that the work is now **asynchronous**: the producer learns that the message was accepted, not that the work succeeded. If the user must see the result in the same response, a queue alone is the wrong shape.

Amazon SQS is the managed queue. Before acknowledging a send it stores the message redundantly across several Availability Zones. Consumers *pull*: they ask the queue for messages.

## The life of a message

1. A producer calls `SendMessage`.
2. A consumer calls `ReceiveMessage`. The message **stays in the queue** but is hidden from other receives.
3. The consumer does the work.
4. The consumer calls `DeleteMessage`.

Step 4 is the acknowledgment. SQS cannot know that your processing succeeded, so receiving a message never removes it. If the consumer crashes between steps 2 and 4, the message comes back and can be received again. A crash does not lose it while it is within the retention period, and that is exactly why the same message can be processed twice.

A message that nobody deletes does not stay forever. It is removed when it is older than the queue's **retention period**: 4 days by default, configurable from 60 seconds to 14 days.

## What a standard queue promises

The default queue type is the **standard queue**. It offers a nearly unlimited number of API calls per second, and in exchange makes two weak promises:

- **Delivery is at least once.** Copies of a message live on several servers. If one is unavailable when you delete the message, its copy survives and can be delivered again.
- **Order is best effort.** Messages usually arrive roughly as sent, and sometimes do not.

So the consumer must be **idempotent**: processing a message twice must leave the same result as once. Record the business identifier of the work (an order ID, say) with a conditional write, and skip repeats. If order or duplicate sends really matter, you want a FIFO queue, the subject of the next lesson.

## Visibility timeout

The hidden period is the **visibility timeout**. It starts when the message is delivered to a consumer. The default is 30 seconds, the range is 0 seconds to 12 hours, and you can set it on the queue or for an individual message.

- **Too short:** the work is still running when the message reappears, and a second consumer starts the same job.
- **Too long:** a consumer that crashed leaves its message hidden for a long time before anyone retries it.

The way out of that trade is to start with a moderate value and **extend it while you work**, with `ChangeMessageVisibility`. This heartbeat keeps a healthy consumer's message hidden, while a dead consumer stops extending and the message returns soon. Extending does not reset the hard limit: 12 hours counted from when the message was first received. For longer work, split the task or orchestrate it with Step Functions, which comes later.

The same call with a timeout of **0** does the opposite: it releases a message at once when this consumer decides not to handle it.

A sketch of a consumer with a heartbeat (`handle` stands for your own idempotent code):

```python
import logging
import threading
import boto3

sqs = boto3.client("sqs")

def consume_one(queue_url):
    response = sqs.receive_message(
        QueueUrl=queue_url, MaxNumberOfMessages=1,
        WaitTimeSeconds=20, VisibilityTimeout=60)

    for message in response.get("Messages", []):
        receipt = message["ReceiptHandle"]
        done = threading.Event()

        def heartbeat():
            while not done.wait(20):  # leaves time to retry within 60 seconds
                try:
                    sqs.change_message_visibility(
                        QueueUrl=queue_url, ReceiptHandle=receipt,
                        VisibilityTimeout=60)
                except Exception:
                    # One failed call must not end the heartbeat.
                    logging.exception("heartbeat failed")

        beat = threading.Thread(target=heartbeat, daemon=True)
        beat.start()
        try:
            handle(message["Body"])
        finally:
            done.set()
            beat.join()
        # Reached only on success; otherwise the message becomes visible again.
        sqs.delete_message(QueueUrl=queue_url, ReceiptHandle=receipt)
```

The visibility timeout reduces duplicates but does not rule them out. A standard queue can deliver a message again even inside the timeout, so idempotency is still required.

Messages that are received and not yet deleted are **in flight**. A standard queue allows about 120,000. At the limit, short polling returns an `OverLimit` error, while long polling returns no new messages until the count drops. Deleting promptly keeps you clear of it.

## Short and long polling

With **short polling**, the default, `ReceiveMessage` asks only a sample of the SQS servers and answers at once. It can come back empty although messages exist on servers it did not ask.

With **long polling** (`WaitTimeSeconds` above 0, at most 20) the request queries all servers and waits until at least one message is available or the time runs out. You get fewer empty responses, fewer false empties and a lower bill, and messages are still returned as soon as they arrive.

Set it per request, or for the whole queue with the `ReceiveMessageWaitTimeSeconds` attribute, which applies when the request does not set its own value.

## Delaying messages and large payloads

A **delay queue** hides *new* messages for up to 15 minutes before any consumer can see them. On a standard queue, **message timers** (`DelaySeconds`) do the same for individual messages. Do not confuse this with the visibility timeout, which starts only after a message is received. On a standard queue, changing the queue's delay does not affect messages already in it. For schedules further out, use EventBridge Scheduler.

A message can be up to 1 MiB of XML, JSON or plain text. For more, store the payload in Amazon S3 and send a pointer. The SQS Extended Client Library (Java and Python) does this, for payloads up to 2 GB.

## Dead-letter queues and redrive

A message that can never be processed, such as a malformed one, would cycle until it expired. A **dead-letter queue** (DLQ) takes it out of the way. It is an ordinary queue that you create, in the same account and Region, and name in the source queue's **redrive policy** with a `maxReceiveCount`: how many times a message may be received before SQS moves it. A value of 1 sends a message there after a single failure, so leave room for retries.

A DLQ can also limit who uses it, with a **redrive allow policy**: all source queues (the default), up to 10 named queues (`byQueue`), or none (`denyAll`).

Two details are easy to miss:

- On a standard queue the message keeps its **original timestamp** when it moves, so its age counts against the DLQ's retention from the first send. Give the DLQ a longer retention than the source.
- A moved message is not fixed. Alarm on the DLQ, read the logs and find the cause.

After fixing the bug, use **dead-letter queue redrive** to move the messages back to the source queue, or to another queue of the same type. You can cap the rate so the consumer is not flooded. Redrive cannot filter or edit messages, and each redriven message gets a new message ID and a fresh retention period.

Lambda can poll a queue for you, with batching, partial failures and scaling. That is covered in "Consuming SQS queues".

## How the exam asks

- *"The web tier times out when the backend is slow or busy."* Put a queue between them and process asynchronously.
- *"The same job runs twice while the first worker is still busy."* Raise or extend the visibility timeout, and keep the work idempotent.
- *"Empty responses are driving up cost."* Long polling.
- *"Each new message must wait a few minutes before processing."* A delay queue.
- *"Some messages fail forever."* A redrive policy with a dead-letter queue.

The traps:

- Treating a receive as a delete. An undeleted message comes back.
- A delay queue to stop duplicate processing: delay acts before the first receive, not during processing.
- A longer retention period to get more time to process: retention is how long a message lives, not how long it is hidden.
- Expecting a standard queue to keep order or to never repeat.

## Recap

- A queue decouples producer and consumer; consumers pull and delete.
- Standard: nearly unlimited throughput, at least once, best-effort order.
- Visibility timeout: 30 seconds by default, 12 hours at most, extend it while working.
- Long polling waits up to 20 seconds and queries all servers.
- Delay up to 15 minutes; message up to 1 MiB; retention 4 days by default.
- DLQ through a redrive policy; redrive after fixing the cause.

## Sources

- [What is Amazon Simple Queue Service?](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html)
- [Amazon SQS standard queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues.html)
- [Amazon SQS at-least-once delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
- [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html)
- [Amazon SQS short and long polling](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-short-and-long-polling.html)
- [Amazon SQS delay queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-delay-queues.html)
- [Using dead-letter queues in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html)
- [Configuring a dead-letter queue redrive](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-configure-dead-letter-queue-redrive.html)
- [Amazon SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
