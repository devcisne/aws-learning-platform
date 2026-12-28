## What limits throughput

A standard Amazon SQS queue supports a nearly unlimited number of API calls per second. So when a system moves messages slowly, the limit is usually in the **clients**. SQS is an HTTP request-response service: one thread on one connection waits for each answer before sending the next request. At 20 ms per request, that is about 50 requests per second.

There are two ways past that, and they combine:

- **Scale horizontally:** more threads per client, more clients, or both. Adding clients gives close to linear gains.
- **Batch:** move more messages in each round trip.

(How Lambda scales its own pollers, and its batch settings, are in the Lambda events topic. This lesson is about consumers and producers in general.)

## Batching

`SendMessageBatch`, `DeleteMessageBatch` and `ChangeMessageVisibilityBatch` handle up to **10 messages** in one action. There is no `ReceiveMessageBatch`: `ReceiveMessage` itself returns up to 10 when you set `MaxNumberOfMessages`.

Batching spreads one round trip's latency over several messages, uses threads and connections better, and cuts cost because SQS charges by request. It suits producers that generate many messages in a short time, so that waiting to fill a batch is brief. The total size of a send batch is limited to 1 MiB.

A batch request **can succeed while some entries failed**. Always read the failures and retry them as needed.

A single message can be at most 1 MiB. For larger payloads, the Extended Client Library (Java or Python) stores the payload in Amazon S3 and sends a reference. Unconsumed messages are kept for 4 days by default, up to 14.

For Java, the Buffered Asynchronous Client batches on your behalf without changing producers or consumers. It does not support FIFO queues.

## Long polling

**Short polling** is the default. `ReceiveMessage` asks only a **subset** of SQS servers and answers at once, even with nothing. That causes two kinds of waste: empty responses, and **false empty** responses, where messages exist on servers that were not asked.

**Long polling** asks **all** servers and waits until at least one message is available or the wait time expires, at most **20 seconds**. You get fewer requests, lower cost, and messages as soon as they arrive. Waiting longer does not delay a message.

You turn it on with `WaitTimeSeconds` on the call, or with the queue attribute `ReceiveMessageWaitTimeSeconds` for calls that do not specify it. A call that sends `WaitTimeSeconds=0` polls short even if the queue says otherwise.

```python
# Sketch for a standard queue: process() and log are your own.
def poll_once(sqs, queue_url):
    response = sqs.receive_message(QueueUrl=queue_url,
                                   MaxNumberOfMessages=10, WaitTimeSeconds=20)
    done = []
    for i, message in enumerate(response.get("Messages", [])):
        try:
            process(message["Body"])    # must be safe to run twice
        except Exception:
            log.exception("processing failed")
            continue                    # not deleted, so it becomes visible again
        done.append({"Id": str(i), "ReceiptHandle": message["ReceiptHandle"]})
    if done:
        result = sqs.delete_message_batch(QueueUrl=queue_url, Entries=done)
        for failure in result.get("Failed", []):
            log.warning("delete failed: %s", failure["Id"])   # may be processed again
```

Only messages that were processed are deleted. The visibility timeout must cover the whole batch here, because nothing is deleted until the loop ends. In a FIFO queue, do not skip past a failure like this: processing a later message of the same group would break the order.

A message that always fails keeps coming back until it expires. Configure a **dead-letter queue**, which captures messages that fail repeatedly so you can examine them.

## Visibility timeout for long work

A received message stays in the queue but is **hidden** for the visibility timeout (30 seconds by default). Delete it in time, or it reappears and is processed again. Set the timeout too high and a crashed consumer's messages take that long to be retried.

When processing time varies, use a moderate timeout and a **heartbeat** that extends it while you work, with `ChangeMessageVisibility`:

```python
import threading

def handle_long(sqs, queue_url, message):   # queue visibility timeout: 60 s
    stop = threading.Event()

    def heartbeat():
        while not stop.wait(20):
            try:
                sqs.change_message_visibility(
                    QueueUrl=queue_url, ReceiptHandle=message["ReceiptHandle"],
                    VisibilityTimeout=60)
            except Exception:
                log.exception("heartbeat failed")   # try again on the next tick

    thread = threading.Thread(target=heartbeat, daemon=True)
    thread.start()
    try:
        process(message["Body"])
    finally:
        stop.set()
        thread.join()
    sqs.delete_message(QueueUrl=queue_url, ReceiptHandle=message["ReceiptHandle"])
```

If processing raises, the heartbeat stops and the message returns after the timeout. A failed heartbeat call is logged and retried 20 seconds later, so one passing error does not end the extensions. If they keep failing, the message can be delivered to another consumer while this one still works, so processing must be idempotent.

- A message can stay hidden for at most **12 hours from when it was first received**. Extending does not reset that. For longer work, split it or use AWS Step Functions.
- Setting the timeout to **0** releases a message you will not process, so another consumer can take it at once.
- Delivery is **at least once**: neither standard nor FIFO queues guarantee that the timeout prevents every redelivery, so make processing idempotent.
- Received, undeleted messages are **in flight**. A standard queue allows about 120,000. At the limit, short polling returns an `OverLimit` error, while long polling returns no new messages and no error.

## FIFO queues and message groups

A FIFO queue keeps order **within a message group**, set by `MessageGroupId`, which is required. Messages of one group are processed one at a time, in order: while a group has a message in flight, later receives get no more from that group until it is deleted or becomes visible again. Different groups proceed in parallel.

So the group ID sets your parallelism. If every message has the group `orders`, the queue is a single line and extra consumers sit idle. If the ID is the customer ID, each customer's events stay ordered while customers are processed side by side. Order only what must be ordered.

### Throughput of FIFO queues

Without high throughput mode, a FIFO queue is limited to 300 transactions per second per API action, or 3,000 messages per second with batches of 10. **High throughput mode** raises the limits much further; the exact figures depend on the Region. In that mode SQS adds **partitions** as the request rate grows and places each message by a hash of its group ID, so many distinct values spread the load. To use it well:

- use many message group IDs;
- batch, preferably messages of the same group together when sending;
- receive 10 at a time and delete those receipt handles in one batch;
- use long polling, to avoid spending requests on empty responses.

If you do not need ordering, a standard queue is simpler.

## The SNS side

For **FIFO topics**, high throughput is enabled by setting `FifoThroughputScope` to `MessageGroup` (the default is `Topic`). It **cannot be reverted**. The same attribute governs deduplication scope (the default is topic-level deduplication), so this is not only a throughput switch. Here too, throughput improves with more message groups. If FIFO queues subscribe to the topic, enable high throughput on them as well, so delivery keeps up. A sudden, large jump in publishing can be throttled for a while as the topic scales.

## How the exam asks

- *"Many empty responses; reduce cost."* Long polling.
- *"Fewer API calls for the same volume."* Batch send, receive and delete.
- *"One consumer thread cannot keep up with a standard queue."* More threads or instances.
- *"Processing sometimes takes longer than the timeout."* Extend it with `ChangeMessageVisibility`.
- *"A FIFO queue is slow and consumers are idle."* More message group IDs, chosen by what must stay ordered.

Traps:

- Raising the visibility timeout to increase throughput. It controls redelivery, not speed.
- Assuming an HTTP success means every batch entry succeeded.
- Short polling in a tight loop to get messages sooner.
- A unique group ID per message when order matters: it removes the ordering.

## Recap

- One thread is bounded by latency: add clients and threads, and batch up to 10.
- Long polling: all servers, up to 20 seconds, fewer empty responses.
- Delete what succeeded; check batch failures; be idempotent.
- Heartbeat long tasks; 12 hours is the hard ceiling.
- FIFO parallelism equals message groups; high throughput mode raises the limits.

## Sources

- [Increasing throughput with horizontal scaling and action batching](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-throughput-horizontal-scaling-and-batching.html)
- [Batch actions](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-batch-api-actions.html)
- [Short and long polling](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-short-and-long-polling.html)
- [Visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html)
- [Using the message group ID](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/using-messagegroupid-property.html)
- [Message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [High throughput for FIFO queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/high-throughput-fifo.html)
- [High throughput FIFO topics](https://docs.aws.amazon.com/sns/latest/dg/fifo-high-throughput.html)
