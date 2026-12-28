## Publish once, deliver to many

A queue gives each message to a consumer that then deletes it. When an order is placed and billing, shipping and analytics **all** need to know, one queue is wrong: the three would compete for messages and each would see only some.

Amazon SNS solves this with **publish/subscribe**. A publisher sends a message to a **topic**. Every **subscription** on the topic gets its own copy, pushed to its endpoint. The publisher does not know who the subscribers are, so adding a fourth consumer changes nothing in the order service.

Subscriber endpoints include Amazon SQS, Lambda, HTTP or HTTPS, Amazon Data Firehose, email, mobile push and SMS. SNS covers both application-to-application messaging and messages to people, which is why alerts by email or text usually mean SNS.

## Fan-out to queues

SNS pushes; it is not a place where messages wait for a consumer to come and get them. The standard design for reliable fan-out is therefore **one SQS queue per consumer, each subscribed to the topic**:

```text
                 +--> billing queue   --> billing workers
order service --> topic --> shipping queue  --> shipping workers
                 +--> analytics queue --> analytics workers
```

Each part does one job. The topic copies the message. Each queue holds its copy until that consumer is ready, retries it on the consumer's own visibility timeout, and has its own dead-letter queue. A consumer that is down for an hour comes back to a backlog, and the others never notice. You can also add a queue for a test environment that receives real production messages, once you have considered data privacy.

The queue has to allow it. The queue's **access policy** must let the SNS service deliver to it; a policy that blocks SNS makes deliveries to that queue fail while the other subscribers keep receiving.

## What arrives in the queue

By default the queue does not receive your message as you published it. It receives a **JSON envelope**:

```json
{
  "Type": "Notification",
  "MessageId": "63a3f6b6-d533-4a47-aef9-fcf5cf758c76",
  "TopicArn": "arn:aws:sns:us-west-2:123456789012:orders",
  "Subject": "OrderPlaced",
  "Message": "{\"orderId\": \"42\", \"total\": 30}",
  "Timestamp": "2012-03-29T05:12:16.901Z"
}
```

The signature fields and `UnsubscribeURL` are omitted here. Note that `Message` is a **string**. If you published JSON, a consumer has to decode twice:

```python
import json

def order_from(queue_message_body):
    envelope = json.loads(queue_message_body)  # the SNS notification
    return json.loads(envelope["Message"])     # what the publisher sent
```

If the consumer expects only the published payload, for instance because the same queue also receives messages sent straight to it, turn on **raw message delivery** on the subscription. SNS then strips its metadata and sends the message as is:

```bash
# Set SUBSCRIPTION_ARN to the queue's subscription.
aws sns set-subscription-attributes \
  --subscription-arn "$SUBSCRIPTION_ARN" \
  --attribute-name RawMessageDelivery --attribute-value true
```

Raw delivery is set **per subscription** and works for SQS, HTTP/S and Firehose endpoints. For HTTP/S and Firehose, raw delivery **does not send message attributes**. With it, an SQS subscription can carry at most 100 message attributes; SNS discards a message with more for that subscription.

## Message filtering

By default a subscriber receives everything published to the topic. A **filter policy** on a subscription narrows that: SNS compares each message with the policy, and delivers it to that subscriber only if **all** the policy's conditions are satisfied. A message that does not match is simply not sent to that subscription. Other subscriptions are judged by their own policies.

The `FilterPolicyScope` attribute says what the policy looks at:

| Scope | Policy is matched against |
|---|---|
| `MessageAttributes` (default) | The message's attributes |
| `MessageBody` | The payload, which must be well-formed JSON |

So a publisher that puts the event type only in the body, with a subscription left on the default scope, is a mismatch: the policy looks for attributes that are not there.

Filtering at the subscription beats filtering in the consumer. Unwanted messages never enter the queue, so nothing has to receive, inspect and delete them. It also beats creating a topic per message type, which pushes routing knowledge back into the publisher.

## Delivery retries and lost messages

A push can fail. SNS separates two kinds of failure:

- **Server-side errors:** the endpoint's system is unavailable or cannot process a valid request. SNS retries with backoff.
- **Client-side errors:** the endpoint was deleted, or its policy no longer allows SNS. SNS does **not** retry.

How long SNS keeps trying depends on the endpoint. For AWS managed endpoints (SQS and Lambda) the policy makes up to 100,015 attempts over 23 days. For email, SMS and mobile push it is 50 attempts over 6 hours. **Only HTTP/S** delivery policies can be customized, including a limit on deliveries per second to protect a small server. A custom policy's total retry time cannot exceed 3,600 seconds. For HTTP/S, 5XX and 429 responses are retried and other errors are treated as permanent.

When retries are exhausted, or at once for a client-side error, SNS **discards** the message. To keep it, give the subscription a dead-letter queue.

## Dead-letter queues belong to the subscription

The DLQ of SNS is an SQS queue named in the **subscription's redrive policy**, not on the topic, because delivery happens per subscription:

```json
{ "deadLetterTargetArn": "arn:aws:sqs:us-east-2:123456789012:shipping-undelivered" }
```

It must be in the same account and Region as the subscription. An encrypted DLQ needs a customer managed KMS key whose key policy lets SNS use it.

Do not mix this up with the queue's own DLQ:

| DLQ set on | Catches messages that |
|---|---|
| SNS subscription | SNS could not deliver |
| SQS queue | Arrived but consumers failed to process |

To be alerted, alarm on `ApproximateNumberOfMessagesVisible` of the DLQ. `NumberOfMessagesSent` does not capture messages that reach a DLQ because of failed processing attempts.

## FIFO topics

A **FIFO topic** adds ordering and deduplication to fan-out. It delivers to subscribed SQS queues in the order published within each message group. What the consumer sees depends on the queue:

| Subscribed queue | Consumer sees |
|---|---|
| SQS FIFO | Publish order, no duplicates introduced |
| SQS standard | Possible reordering and duplicates |

A FIFO queue still redelivers a message that the consumer does not delete in time. So end-to-end ordering needs **both** a FIFO topic and FIFO queues. Each subscriber is ordered independently, with no order between subscribers. A FIFO subscription's DLQ is a FIFO queue. SNS also assigns each message a sequence number, carried with the other SNS metadata, so raw delivery removes it.

Lambda functions and topics as direct triggers are covered in "S3 and SNS triggers, filtering and loops".

## How the exam asks

- *"Several services must each process every order, and a slow one must not affect the rest."* A topic with one queue per service.
- *"One service needs only refunds, without code changes to the publisher."* A filter policy on its subscription.
- *"The consumer cannot parse messages since the queue was subscribed."* The SNS envelope: unwrap it, or enable raw delivery.
- *"Notifications that cannot be delivered must be kept."* A DLQ on the subscription.

The traps:

- Several independent consumers on one queue: they split the messages.
- A DLQ on the topic: it is set on the subscription.
- Filtering on the body while the scope is still the default.
- A FIFO topic with standard queues, expecting order.
- Expecting SNS to hold messages for a consumer that polls later: that is the queue's job.

## Recap

- A topic pushes a copy to every subscription.
- Fan-out to SQS gives each consumer its own buffer and failures.
- The queue gets a JSON envelope unless raw delivery is on.
- Filter policies act on attributes by default, or on the body.
- SNS retries server-side errors; client-side errors are not retried.
- DLQ per subscription; FIFO topic plus FIFO queue for ordering.

## Sources

- [What is Amazon SNS?](https://docs.aws.amazon.com/sns/latest/dg/welcome.html)
- [Fanout Amazon SNS notifications to Amazon SQS queues](https://docs.aws.amazon.com/sns/latest/dg/sns-sqs-as-subscriber.html)
- [Amazon SNS raw message delivery](https://docs.aws.amazon.com/sns/latest/dg/sns-large-payload-raw-message-delivery.html)
- [Amazon SNS message filtering](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering.html)
- [Amazon SNS subscription filter policy scope](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering-scope.html)
- [Amazon SNS message delivery retries](https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html)
- [Amazon SNS dead-letter queues](https://docs.aws.amazon.com/sns/latest/dg/sns-dead-letter-queues.html)
- [Message ordering and deduplication using Amazon SNS FIFO topics](https://docs.aws.amazon.com/sns/latest/dg/sns-fifo-topics.html)
- [Amazon SNS message ordering details for FIFO topics](https://docs.aws.amazon.com/sns/latest/dg/fifo-topic-message-ordering.html)
