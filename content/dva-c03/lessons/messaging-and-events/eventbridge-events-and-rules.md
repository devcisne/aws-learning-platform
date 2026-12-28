## Events and buses

An **event** records that something changed: an instance started running, a stack was updated, your application accepted an order. Events are JSON objects with the same top-level fields, including `source`, `detail-type`, `account`, `region`, `time`, `resources` and `detail`, which holds the specifics.

An **event bus** is a router. Sources send events to it, and it delivers each one to zero or more targets. The producer knows nothing about the targets.

The documentation now names two kinds of bus, and the difference matters when you read it:

- The **default bus** and buses called **Custom Event Bus - Classic** route with **rules and targets** that the bus owner writes. Every account has a default bus, and events from AWS services in the account arrive there.
- The newer bus called simply **Custom Event Bus** routes to **subscribers**. It is described at the end. AWS recommends it for new applications.

Most of this lesson is about rules. AWS service events reach the default bus, where rules route them; the newer bus can also ingest them through an event source.

## Rules and event patterns

A **rule** belongs to one bus and holds an **event pattern**. A pattern has the same structure as the events it matches, and lists the values you accept:

```json
{
  "source": ["com.example.orders"],
  "detail-type": ["OrderPlaced"],
  "detail": {
    "channel": ["web"]
  }
}
```

An event matches only if it satisfies all of these: this source, this type, and this value inside `detail`. Fields the pattern does not mention are ignored.

Matching behaves like this:

- Every rule on the bus is evaluated, so one event can match **several rules**.
- A rule can have up to **five targets**, which run in parallel.
- An event that matches no rule causes no action, and no error.

Routing is by the **content** of the event, so the publisher does not choose a destination and needs no change when a new consumer appears. Be precise, though: a rule whose action produces an event that matches the same rule loops forever.

A rule can also run **on a schedule** instead of matching events, but that is now a legacy feature. **EventBridge Scheduler** is recommended for recurring and one-time tasks.

## Publishing your own events

Applications send events with `PutEvents`, up to **10 entries** per request with a total size under 1 MB. For anything larger, put the data in S3 and send its address.

The important behavior: **a request can partly fail**. EventBridge processes the other entries, and the response still arrives normally. It contains `FailedEntryCount` and one result per entry, **in request order**: successful ones have an event ID, failed ones an `ErrorCode`. Your code must check and resend the failures, and only those.

```python
import time
import boto3

events = boto3.client("events")

def publish(entries, attempts=5):
    """entries: up to 10 dicts with Source, DetailType and Detail (a JSON string)."""
    for attempt in range(attempts):
        response = events.put_events(Entries=entries)
        if response["FailedEntryCount"] == 0:
            return
        entries = [sent for sent, result in zip(entries, response["Entries"])
                   if "ErrorCode" in result]
        time.sleep(0.1 * 2 ** attempt)  # back off before resending
    raise RuntimeError(f"{len(entries)} events were not accepted")
```

One silent failure is worse. An event sent to a bus that **does not exist** is dropped, yet the response is a success and does not count it as failed. A typo in a bus name looks like a rule that never fires.

## Targets, permissions and transformation

Targets include Lambda functions (invoked asynchronously), Step Functions state machines, SQS queues, SNS topics, Kinesis and Firehose streams, ECS tasks, CodeBuild projects, CloudWatch log groups, **API destinations** (external HTTPS endpoints) and **other event buses**, in the same or another account.

For a bus in another account on the Classic side, the receiving bus grants access in its **resource policy**, or you forward events to a bus in that account.

EventBridge needs permission to reach a target. One way is an **IAM role** that it can assume (`events.amazonaws.com`), set on the target. Some resources are instead opened to it by their own **resource-based policy**, as with a Lambda function's, or the queue policy for a dead-letter queue described below. So check which kind the target takes. If an SQS target is encrypted with KMS, the key policy must also let EventBridge use the key, and a queue encrypted with an AWS owned key is not supported. A FIFO queue target needs a message group ID, set in the target's parameters.

A target often wants a different shape from the event. An **input transformer** changes it without a function in between. The *input path* assigns variables from the event, and the *input template* uses them:

```json
{
  "InputPathsMap": { "id": "$.detail.orderId", "total": "$.detail.total" },
  "InputTemplate": "{\"order\": <id>, \"amount\": <total>}"
}
```

In a JSON template, do not add quotes around a variable that stands for an object or array. A variable whose path is missing from the event is not created, so check paths against a sample event.

## Failed deliveries

If delivery to a target fails with a retriable error, such as the target being unavailable, EventBridge retries with exponential backoff and jitter, **by default for 24 hours and up to 185 times**. You set both limits in the target's **retry policy**. After that the event is **dropped**.

To keep it, configure a **dead-letter queue on the rule's target**. It must be a **standard** SQS queue in the rule's Region. Each message carries attributes such as the rule ARN, target ARN and error code, which tell you why it failed.

Not everything is retried. For missing permissions or a target that no longer exists, EventBridge makes no retry and sends the event straight to the DLQ if there is one.

The console adds the queue's resource policy for a same-account DLQ. With the API (`PutTargets`) or across accounts you must grant `events.amazonaws.com` permission to `sqs:SendMessage` yourself.

A DLQ here covers **delivery**. Once Lambda has accepted an event, a failing function is handled by Lambda's asynchronous retries, described in "Synchronous and asynchronous invocation".

## Archive and replay

Classic buses do not keep events. An **archive** does: it collects events from one bus, all or those matching a pattern, for a retention period that is indefinite by default. You can then **replay** a time range back to that same bus, optionally only to chosen rules, for example after fixing a bug or to feed a new consumer.

- Replayed events carry a `replay-name` field.
- Order is not guaranteed to match the original.
- Events can take a while to reach the archive, so wait about 10 minutes before replaying recent ones.
- Consumers receive events again, so they must be idempotent.

## The newer Custom Event Bus and pipes

The newer **Custom Event Bus** differs in ways that change a design answer:

| Need | Newer bus | Classic bus |
|---|---|---|
| Keep events | Built in, 1 to 365 days | Add an archive |
| Ordering | FIFO per event group | Not available |
| Deduplicate publishes | 5-minute window | Not available |

It also has one target per **subscriber**, is shared with other accounts through AWS RAM so each team creates its own subscribers, and accepts non-JSON payloads through `PutRawEvents`.

**EventBridge Pipes** is for point-to-point integration: one source, one target, with filtering and enrichment on the way. A common pairing is a pipe from a DynamoDB stream into a bus.

## How the exam asks

- *"React when an AWS resource changes state."* A rule with an event pattern on the default bus.
- *"Route by a field in the payload to different services."* Rules with different patterns.
- *"Events lost while the target was down."* A retry policy and a DLQ on the target.
- *"Reprocess last week's events."* An archive and a replay.
- *"The target needs a different format, with no code."* An input transformer.

The traps:

- Ignoring `FailedEntryCount` because the call did not throw.
- Expecting order from rules on a Classic bus.
- A FIFO queue as an EventBridge DLQ.
- Turning on an archive after the events you want to replay have passed.
- More than five targets on one rule: use more rules.

## Recap

- A bus routes by content; producers do not address consumers.
- AWS service events arrive on the default bus.
- Up to five targets per rule; several rules can match.
- Check partial failures on `PutEvents`.
- Retries for 24 hours and 185 attempts by default, then drop unless a DLQ exists.
- Archive before you need to replay.

## Sources

- [What Is Amazon EventBridge?](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-what-is.html)
- [Amazon EventBridge event bus](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-bus.html)
- [Events in Amazon EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-events.html)
- [Rules in Amazon EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rules.html)
- [Amazon EventBridge event patterns](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-patterns.html)
- [Sending events with PutEvents](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-putevents.html)
- [Event bus targets](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-targets.html)
- [Amazon EventBridge input transformation](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-transform-target-input.html)
- [How EventBridge retries delivering events](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html)
- [Using dead-letter queues in EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html)
- [Archiving and replaying events](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-archive.html)
- [What is the EventBridge Custom Event Bus?](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-what-is.html)
