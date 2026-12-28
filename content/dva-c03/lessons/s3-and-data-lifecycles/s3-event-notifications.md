## Reacting to changes instead of polling

**S3 Event Notifications** tell another service when something happens in a bucket, so nothing has to keep listing it. You add a notification configuration to the bucket that says which events to publish and where to send them.

Common event types:

| Event type | Fires when |
|---|---|
| `s3:ObjectCreated:*` | an object is created by PUT, POST, copy or multipart completion |
| `s3:ObjectRemoved:*` | a delete removes a version or adds a delete marker |
| `s3:ObjectRestore:*` | a restore starts, completes or its copy expires |
| `s3:LifecycleExpiration:*` | a lifecycle rule deletes or marks an object |
| `s3:LifecycleTransition` | a lifecycle rule changes an object's class |

The list is longer (tagging, replication and others). Two details are easy to miss. `ObjectRemoved` does **not** fire for lifecycle deletions, which have their own event types. And choosing only `s3:ObjectCreated:Put` misses large files, because a multipart upload raises `CompleteMultipartUpload`. Use the `*` form unless you mean to be selective.

## Destinations

| Destination | Choose it when |
|---|---|
| Lambda function | code should run directly on the event |
| SQS standard queue | work should be buffered and consumed at your own pace |
| SNS standard topic | several subscribers need the same event |
| EventBridge | you need rich routing, many targets or a FIFO queue |

Each notification entry names **one destination**. SNS topics, SQS queues and functions must be in the **same Region** as the bucket, and S3 needs permission to use them, granted on the destination's side. For Lambda this is the function's resource-based policy; that setup, asynchronous invocation and recursive loops are covered in the "Lambda events and errors" topic. The short version of the loop rule: do not write output back to a place that triggers the same notification.

**FIFO** queues and topics are not supported as direct destinations. To reach an SQS FIFO queue, go through EventBridge.

For SQS, keep the queue's `MaximumMessageSize` at 64 KB or more, since a notification can be that large and a queue with a smaller limit rejects it.

## Filtering by key

A notification can be limited by key **prefix** and **suffix**:

```json
{
  "QueueConfigurations": [
    {
      "Id": "new-photos",
      "QueueArn": "arn:aws:sqs:us-east-1:123456789012:photos",
      "Events": ["s3:ObjectCreated:*"],
      "Filter": {
        "Key": {
          "FilterRules": [
            { "Name": "prefix", "Value": "incoming/" },
            { "Name": "suffix", "Value": ".jpg" }
          ]
        }
      }
    }
  ]
}
```

- Wildcards such as `*` are not allowed in the values.
- Special characters must be URL-encoded, and a space written as `+`.
- Two entries for the same event type must not have **overlapping** filters. The same prefix is fine only if the suffixes cannot both match, such as `.jpg` and `.png`.
- An entry with **no filter** overlaps every filtered entry for the same event type, and `ObjectCreated:*` includes `ObjectCreated:Put`, so those two count as the same type.

So you cannot point two destinations at the same new objects. Send the event to one SNS topic or to EventBridge and fan out from there.

## EventBridge

EventBridge is switched on per bucket, and then **all** S3 events go to it; you do not select types on the bucket. You filter in EventBridge **rules**, which can route a match to several targets. Its event names differ, for example `Object Created` and `Object Deleted`, and the latter says whether the object was permanently deleted or given a delete marker. Unlike `s3:ObjectRemoved`, `Object Deleted` also covers lifecycle expiration; its `reason` field tells an API delete from an expiration. Designing rules is part of "SQS, SNS and EventBridge".

## What arrives

A notification is JSON with a `Records` array, one event per message:

```json
{
  "Records": [{
    "eventName": "ObjectCreated:Put",
    "s3": {
      "bucket": { "name": "example-bucket" },
      "object": { "key": "incoming/red+flower.jpg", "size": 1024,
                  "sequencer": "0055AED6DCD90281E5" }
    }
  }]
}
```

It describes the object but does not contain it. Three things to handle:

- **The key is URL-encoded.** `red flower.jpg` arrives as `red+flower.jpg`, so decode it before calling S3 or you get "no such key".
- **A test message** (`s3:TestEvent`) is sent when a notification is set up, and it has no `Records` array.
- **The structure can gain fields.** Ignore the ones you do not know.

## Delivery: at least once, in any order

Notifications usually arrive within seconds but can take a minute or longer. They are delivered **at least once**, so duplicates happen. They are **not guaranteed to arrive in order**: the delete of a key can reach you before the earlier create.

So make the consumer idempotent, and when order matters use the **`sequencer`** field. For events on the **same key**, the greater hexadecimal value happened later. Values can differ in length, so left-pad the shorter one with zeros before comparing. It says nothing about the order of different keys.

This handler keeps an index of an **unversioned** bucket in a DynamoDB table whose partition key is `pk`. The conditional write does the comparison atomically, so two concurrent invocations cannot let an older event win:

```python
import urllib.parse
import boto3
from botocore.exceptions import ClientError

table = boto3.resource("dynamodb").Table("object-index")

def lambda_handler(event, context):
    for record in event.get("Records", []):  # the test message has none
        bucket = record["s3"]["bucket"]["name"]
        obj = record["s3"]["object"]
        key = urllib.parse.unquote_plus(obj["key"])
        seq = obj["sequencer"].rjust(64, "0")  # fixed width makes strings comparable
        try:
            table.put_item(
                Item={"pk": f"{bucket}/{key}", "seq": seq,
                      "lastEvent": record["eventName"]},
                ConditionExpression="attribute_not_exists(pk) OR seq < :seq",
                ExpressionAttributeValues={":seq": seq},
            )
        except ClientError as err:
            if err.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise  # a real failure: let the event be retried
```

A duplicate or a late, older event fails the condition and is ignored. A removal is stored as a row, not deleted from the table, so a late create cannot bring the entry back. The handler assumes a notification for creation and removal events, which are the ones that carry a sequencer.

## Restores and lifecycle actions

Events are also how you follow work that S3 does on its own schedule. A restore from an archive class takes minutes or hours, so subscribe to `s3:ObjectRestore:Completed` and start processing when it arrives, instead of polling the object. `s3:ObjectRestore:Delete` tells you the temporary copy has expired. To audit what lifecycle rules actually did, or to update a catalog when they remove something, subscribe to the lifecycle types; because lifecycle actions are asynchronous, the event is better evidence than the date in the rule.

## Versioned buckets

Events include the `versionId` when versioning is enabled. A consumer that reads the object later may find it already overwritten; asking for the version in the event returns exactly what triggered it. A simple delete raises the delete marker variant, `s3:ObjectRemoved:DeleteMarkerCreated`, while permanently removing a version raises `s3:ObjectRemoved:Delete`.

That second event is why the handler above is wrong for a versioned bucket: deleting an **old** version sends it for a key whose current object still exists, and the index would record the object as removed.

## How the exam asks

- *"Process each file as soon as it is uploaded, with no servers."* A notification to Lambda.
- *"Uploads arrive in bursts and must not be lost while processing is slow."* A notification to an SQS queue.
- *"Several systems must react to the same upload."* SNS fan-out or EventBridge.
- *"Events must reach a FIFO queue."* EventBridge.
- *"Older updates sometimes overwrite newer ones."* Compare sequencers.

The traps:

- Configuring an SQS FIFO queue or SNS FIFO topic as a direct destination.
- Creating two overlapping filters for the same event type.
- Assuming exactly-once, ordered delivery.
- Using the key from the event without decoding it.
- Expecting `ObjectRemoved` to report lifecycle expirations.

## Recap

- Destinations: Lambda, standard SQS, standard SNS, EventBridge; one per entry.
- Filter by prefix and suffix, without wildcards or overlaps.
- Delivery is at least once and unordered; be idempotent and use `sequencer`.
- Decode keys, and tolerate the test message.

## Sources

- [Amazon S3 Event Notifications](https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html)
- [Event notification types and destinations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-event-types-and-destinations.html)
- [Configuring event notifications using object key name filtering](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-filtering.html)
- [Event message structure](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-content-structure.html)
- [Using EventBridge](https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventBridge.html)
- [Process Amazon S3 event notifications with Lambda](https://docs.aws.amazon.com/lambda/latest/dg/with-s3.html)
