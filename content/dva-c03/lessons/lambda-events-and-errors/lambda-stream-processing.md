## A stream is not a queue

A queue hands out messages and deletes each one when it has been processed. A stream is an ordered log: records are divided into **shards**, a consumer keeps its position in each shard, and records disappear when they age out, not when you read them. Lambda reads both Kinesis Data Streams and DynamoDB Streams through an event source mapping, and most of their behavior is the same.

The key consequence is **ordering**. Lambda processes each shard's records in order and, with the default parallelization factor of 1, one batch at a time, so a batch that fails holds back everything behind it in that shard.

## The two sources

**Amazon Kinesis Data Streams** carries records that your producers write. Lambda can read as a shared-throughput consumer, polling each shard about once a second and sharing read throughput with other consumers, or through **enhanced fan-out**, a consumer with a dedicated connection to each shard that lowers latency and pushes records over HTTP/2. Record data arrives base64-encoded in `record["kinesis"]["data"]`. Kinesis itself has its own topic later.

**DynamoDB Streams** records item-level changes to a table. Each change appears once in the stream, the records for one item appear in the order the item was modified, and they are kept for 24 hours. A write that changes nothing produces no record. Lambda polls four times a second. You choose what each record carries with the **stream view type**: `KEYS_ONLY`, `NEW_IMAGE`, `OLD_IMAGE` or `NEW_AND_OLD_IMAGES`. It cannot be edited afterwards; you disable the stream and create a new one. Disabling and re-enabling gives a **new stream** with a different identifier, so a mapping that reads the old one has to be replaced by a mapping for the new one. Design for at most two Lambda functions reading one stream (one for a global table), or reads can be throttled.

## Where reading starts

The mapping has a **starting position**: `TRIM_HORIZON` (the oldest record available) or `LATEST` (only new ones), and for Kinesis also `AT_TIMESTAMP`. For a DynamoDB stream, creating or updating a mapping can take several minutes to take effect, so with `LATEST` the mapping can miss events during that time. When nothing may be lost, use `TRIM_HORIZON`, and make the code idempotent.

## Batches and throughput

A batch comes from a single shard. It is sent when the batching window ends (default 0, up to 5 minutes), the batch size is reached (the Kinesis default is 100, the maximum 10,000) or the payload reaches 6 MB.

For aggregations such as running totals, a mapping can also use **tumbling windows** (`TumblingWindowInSeconds`, up to 900 seconds).

By default a shard is processed by one invocation at a time, so concurrency follows the number of shards. When a consumer falls behind, the **`IteratorAge`** metric grows. You have these options:

| Option | Effect |
|---|---|
| Larger batches, faster code | More records per invocation |
| `ParallelizationFactor` (1 to 10) | Up to that many batches per shard at once |
| More shards (Kinesis) | More batches at once |

With a parallelization factor above 1, Lambda still keeps records with the same partition key (Kinesis) or the same item (DynamoDB) in order; it runs different keys side by side. It therefore helps little if all the traffic shares one key. DynamoDB adds shards by itself as the table's partitions grow.

## What happens on failure

By default, if the function returns an error, Lambda retries **the whole batch** until it succeeds or the records expire, and pauses that shard meanwhile. With default settings one bad record, a **poison record**, can block a shard for up to a week in Kinesis, or a day in DynamoDB, and then be discarded with no record of it.

The mapping gives you the controls:

- **`MaximumRetryAttempts`**: how many times to retry after a function error. The default, -1, means until the record expires.
- **`MaximumRecordAgeInSeconds`**: skip records older than this. The default, -1, means no limit.
- **`BisectBatchOnFunctionError`**: split a failed batch in two and retry each half, which narrows down the bad record and also helps with timeouts. Splitting does not use up retries.
- **On-failure destination**: where to record what was discarded.

Errors where the batch never reaches the function, such as throttling, do not count toward retry attempts. The record age and the stream's retention still apply to them.

```bash
aws lambda update-event-source-mapping \
  --uuid f89f8514-cdd9-4602-9e1f-01a5b77d449b \
  --maximum-retry-attempts 3 \
  --maximum-record-age-in-seconds 3600 \
  --destination-config '{"OnFailure": {"Destination": "arn:aws:sqs:us-east-1:123456789012:stream-failures"}}'
```

Bisecting is turned on separately, with the `BisectBatchOnFunctionError` setting of the mapping. Limits trade completeness for progress: after the limits, Lambda discards the records and moves on. The destination is what makes that acceptable.

The destination of a mapping is configured on the **mapping** and records failures only. It can be an SQS queue, an SNS topic or an S3 bucket, and the execution role needs permission to write to it. There is a catch: for SQS and SNS, Lambda sends only **metadata** (stream ARN, shard ID, first and last sequence numbers, batch size). You must fetch the records from the stream before they expire. An **S3** destination also receives the records themselves.

## Partial batch responses for streams

Turn on `ReportBatchItemFailures` and return the **sequence number** of the failed record. Lambda checkpoints there and retries from that record on. Records before it are normally not redone.

The mapping setting is required. Without it Lambda ignores the response, so a handler that catches the error and returns has reported success, and the failed records are not retried: they are lost to your function.

This differs from SQS. A stream has a position, not a set of individual messages: if you return several identifiers, Lambda takes the lowest one and retries everything from it. So the natural code stops at the first failure. In this sketch, `apply_change` is your own code and `logger` is set up as in the SQS lesson:

```python
def lambda_handler(event, context):
    for record in event["Records"]:
        try:
            apply_change(record)  # idempotent; record["eventName"] says what happened
        except Exception:
            logger.exception("change failed")
            return {"batchItemFailures": [
                {"itemIdentifier": record["dynamodb"]["SequenceNumber"]}
            ]}
    return {"batchItemFailures": []}
```

For Kinesis the identifier is `record["kinesis"]["sequenceNumber"]`.

A null or empty response, or a null or empty list, means complete success. An empty, null or misnamed identifier means complete failure. An escaping exception fails the batch too. If bisecting is also on and you report a failure, Lambda splits at that sequence number and retries only the remaining records. A successful record can still be retried in some cases, so idempotency stays necessary.

## Deletions by Time to Live

DynamoDB TTL deletes expired items, and the stream records those deletions like any other, so a function can archive them. To archive the item's contents, the stream view type must be `OLD_IMAGE` or `NEW_AND_OLD_IMAGES`; the other two do not carry the item as it was before the delete. TTL removals are marked with `userIdentity` of type `Service` and principal `dynamodb.amazonaws.com`, which separates them from deletes made by your application. A filter on that marker (covered in the next lesson) invokes the archiving function only for expirations. In a global table the marker appears only in the Region where TTL performed the delete.

## How the exam asks

- *"One malformed record stops processing."* Bisect, limit retries or record age, and add an on-failure destination. The function-level DLQ does not apply.
- *"`IteratorAge` keeps growing and order per key matters."* Raise the parallelization factor or, for Kinesis, add shards.
- *"Records are reprocessed after a partial failure."* `ReportBatchItemFailures` with sequence numbers.
- *"Recover the discarded data later."* Remember that SQS and SNS destinations hold pointers, and S3 holds the records.
- *"Events written during deployment went missing."* Starting position `LATEST`.

The traps:

- Expecting a stream to skip a bad record on its own. It retries until a limit you set, or expiry.
- Treating SQS tools as stream tools: visibility timeout, redrive policy and maximum concurrency belong to queues.
- Adding reserved or provisioned concurrency to speed up a stream consumer. Neither does: concurrency within a shard comes from `ParallelizationFactor`, and otherwise you need more shards.

## Recap

- Order is per shard; a failing batch blocks it.
- Limit retries and age, bisect on errors, and record discards with a mapping destination.
- Report the first failed sequence number to retry from there.
- `ParallelizationFactor` adds concurrency while keeping key order.
- DynamoDB streams keep 24 hours of changes.

## Sources

- [Using Lambda with Amazon Kinesis Data Streams](https://docs.aws.amazon.com/lambda/latest/dg/with-kinesis.html)
- [Using Lambda with Amazon DynamoDB](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html)
- [Parameters for Kinesis event source mappings](https://docs.aws.amazon.com/lambda/latest/dg/services-kinesis-parameters.html)
- [Retain discarded batch records for Kinesis](https://docs.aws.amazon.com/lambda/latest/dg/kinesis-on-failure-destination.html)
- [Retain discarded records for DynamoDB](https://docs.aws.amazon.com/lambda/latest/dg/services-dynamodb-errors.html)
- [Partial batch response with Kinesis](https://docs.aws.amazon.com/lambda/latest/dg/services-kinesis-batchfailurereporting.html)
- [Partial batch response with DynamoDB](https://docs.aws.amazon.com/lambda/latest/dg/services-ddb-batchfailurereporting.html)
- [Change data capture for DynamoDB Streams](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Streams.html)
- [DynamoDB Streams and Time to Live](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/time-to-live-ttl-streams.html)
- [How Lambda processes records from stream and queue-based event sources](https://docs.aws.amazon.com/lambda/latest/dg/invocation-eventsourcemapping.html)
