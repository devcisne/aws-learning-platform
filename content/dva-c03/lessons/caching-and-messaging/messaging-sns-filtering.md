## Fan-out, and its cost

With **Amazon SNS** a publisher sends one message to a **topic**, and SNS pushes it to every subscriber. Subscribing several **Amazon SQS** queues to one topic is the **fan-out** pattern. Each application gets its own copy in its own queue, and processes it when it can. The publisher does not need the consumers to be available, and adding a consumer does not change the publisher.

SNS gives the immediate push; SQS keeps the message until a consumer deletes it or the retention period ends (4 days by default, up to 14). A consumer that is down or slow builds a backlog in its own queue without holding back the others.

By default, **every subscriber receives every message**. If a billing service only cares about paid orders, it still receives, reads and deletes all the rest. That wastes requests (SQS charges per request), compute and code. A **filter policy** fixes it at the source.

### Letting the topic write to the queue

The queue needs a resource-based policy that allows SNS to send to it. Limit it to your topic with `aws:SourceArn`:

```json
{
  "Version": "2012-10-17",
  "Statement": {
    "Effect": "Allow",
    "Principal": { "Service": "sns.amazonaws.com" },
    "Action": "sqs:SendMessage",
    "Resource": "arn:aws:sqs:us-west-2:123456789012:billing",
    "Condition": {
      "ArnEquals": { "aws:SourceArn": "arn:aws:sns:us-west-2:123456789012:orders" }
    }
  }
}
```

### What arrives in the queue

In the notification format AWS shows for this pattern, the SQS message body is a JSON document from SNS, and your payload is a string inside it:

```json
{
  "Type": "Notification",
  "MessageId": "63a3f6b6-...",
  "TopicArn": "arn:aws:sns:us-west-2:123456789012:orders",
  "Message": "{\"order_id\": \"42\", \"status\": \"paid\"}",
  "Timestamp": "2026-03-29T05:12:16.901Z"
}
```

(Some fields are omitted.) So a consumer of this format parses twice:

```python
import json

def read_order(sqs_message_body):
    envelope = json.loads(sqs_message_body)
    return json.loads(envelope["Message"])
```

Code that looks for `order_id` at the top level of the body will not find it.

## Filter policies

A filter policy is a JSON object that belongs to **one subscription**. Each subscription can have its own, or none. SNS compares each published message with it and delivers the message only if the message satisfies the policy. The topic and the publisher stay the same.

A subscription attribute, `FilterPolicyScope`, says what the policy is compared with:

| Scope | Compared with |
| --- | --- |
| `MessageAttributes` (default) | Attributes published alongside the message |
| `MessageBody` | Properties of the message payload |

Use **body** filtering when the data you filter on is already in the payload and you cannot, or do not want to, change the publisher to add attributes. It requires the payload to be well-formed JSON.

A mismatch of scope is a classic bug. A policy on `status` with the default scope looks only at attributes. If the publisher puts `status` in the body, the subscriber receives nothing, with no error to point at.

Changes to a filter policy are **eventually consistent** and can take up to **15 minutes** to take full effect. Do not conclude that a new policy is wrong after one test a few seconds later.

## Matching rules

Three rules cover most cases.

**Every property in the policy must match (AND).** Properties of the message that the policy does not mention are ignored.

**Within one property, any listed value may match (OR).**

```json
{
  "event": ["order_paid", "order_refunded"],
  "region": ["eu"]
}
```

This reads: event is paid **or** refunded, **and** region is `eu`. A message with no `region` does not match, because a named property has nothing to match against.

**Across different properties, OR needs `$or`.**

```json
{
  "source": ["checkout"],
  "$or": [
    { "total": [{ "numeric": [">", 500] }] },
    { "priority": ["high"] }
  ]
}
```

This delivers checkout messages that are large **or** high priority. SNS treats `$or` as the operator only when its value is an array of at least two objects whose field names are not reserved words such as `numeric` or `prefix`. Otherwise it is read as an ordinary property name.

You cannot apply AND to several values of the same property: listing values always means OR.

## Operators

Besides exact strings, a value can be an object that names an operator:

| Operator | Matches |
| --- | --- |
| `{"prefix": "order-"}` | Values that start with the text |
| `{"suffix": "ball"}` | Values that end with it |
| `{"anything-but": ["test"]}` | Any value except those listed |
| `{"equals-ignore-case": "eu"}` | The text in any case |
| `{"cidr": "10.0.0.0/24"}` | IP addresses in the block |
| `{"numeric": [">", 100]}` | Numbers that satisfy the condition |
| `{"wildcard": "*ball"}` | Values that fit the `*` pattern |

Numeric matching can test exact values, ranges and anything-but. `anything-but` can itself take a prefix, suffix or wildcard.

Exact matching is exact: `"paid"` does not match `"Paid"`. When producers are inconsistent, use `equals-ignore-case` or fix the producer.

For an attribute of type `String.Array`, each element is compared separately. An exact value matches if one of the elements is that value.

## Where to filter

Filtering can happen in three places, and the difference is what has already happened by then:

- **SNS subscription policy:** the message never reaches that queue. No receive, no delete, no invocation.
- **Lambda event source mapping filter** (covered in the Lambda events topic): the message is in the queue, and Lambda discards it before invoking your function.
- **Consumer code:** you have paid for everything and written the check yourself.

So if the requirement is that a queue should receive only certain messages, filter in SNS. A separate topic per message type also works, but it moves the routing decision into the publisher, which then has to change whenever consumers' needs do.

## Publishing in batches

A busy publisher can send up to **10 messages** in one `PublishBatch` request, to standard or FIFO topics, which can cut publishing cost by up to a factor of 10. Each entry has an `Id` that is unique within the request, and the total size must stay within the topic's maximum message size (262,144 bytes by default).

The important part is that a batch **can partly fail**. The call returns normally with a list of successes and a list of failures, so code that only catches exceptions loses messages.

```python
import json, time

def publish_orders(sns, topic_arn, orders):   # at most 10 orders
    pending = [{"Id": str(i), "Message": json.dumps(o)} for i, o in enumerate(orders)]
    rejected = []
    for attempt in range(3):
        response = sns.publish_batch(TopicArn=topic_arn,
                                     PublishBatchRequestEntries=pending)
        failed = response.get("Failed", [])
        rejected += [f["Id"] for f in failed if f["SenderFault"]]   # retrying will not help
        retry_ids = {f["Id"] for f in failed if not f["SenderFault"]}
        pending = [e for e in pending if e["Id"] in retry_ids]
        if not pending:
            break
        if attempt < 2:
            time.sleep(2 ** attempt)
    unsent = rejected + [e["Id"] for e in pending]
    if unsent:
        raise RuntimeError(f"not published: {unsent}")
```

Each failed entry carries its own `SenderFault` flag, so one bad entry does not stop retries for the others. Successful entries are not sent again. If the whole call times out, you cannot know what was accepted, so consumers should tolerate a repeated message. For FIFO topics, each entry also needs a message group ID and a deduplication ID.

## How the exam asks

- *"Each consumer should receive only some events, with no change to the publisher or least code."* A filter policy on each subscription.
- *"The publisher sends JSON and sets no attributes."* Set the scope to `MessageBody`.
- *"Several services must each process every order, independently."* SNS fan-out to one queue per service.
- *"The new policy does not seem to work yet."* Allow up to 15 minutes, then check scope, spelling and case.
- *"Fewer publish requests."* `PublishBatch`, and check the failed list.

Traps:

- One queue shared by several services: each message is processed by one of them, not all.
- Expecting values listed under one property to all be required. They are alternatives.
- Writing two properties and expecting either to be enough. That needs `$or`.
- Reading the queue message body as if it were the published payload.

## Recap

- Fan-out: one topic, one queue per consumer.
- Filter policies are per subscription; scope is attributes by default, or the body.
- AND across properties, OR within a property, `$or` for OR across properties.
- Changes take up to 15 minutes.
- `PublishBatch`: 10 messages, partial failures are possible.

## Sources

- [Message filtering](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering.html)
- [Subscription filter policy scope](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering-scope.html)
- [Subscription filter policies](https://docs.aws.amazon.com/sns/latest/dg/sns-subscription-filter-policies.html)
- [AND/OR logic](https://docs.aws.amazon.com/sns/latest/dg/and-or-logic.html)
- [String value matching](https://docs.aws.amazon.com/sns/latest/dg/string-value-matching.html)
- [Fanout to Amazon SQS queues](https://docs.aws.amazon.com/sns/latest/dg/sns-sqs-as-subscriber.html)
- [Message batching](https://docs.aws.amazon.com/sns/latest/dg/sns-batch-api-actions.html)
- [Increasing throughput with horizontal scaling and action batching](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-throughput-horizontal-scaling-and-batching.html)
- [Amazon SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [IAM JSON policy elements: Condition operators](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition_operators.html)
