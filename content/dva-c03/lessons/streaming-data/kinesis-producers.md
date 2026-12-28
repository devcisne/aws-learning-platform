## Choosing how to write

A producer must supply three things: the stream, a partition key and the data. There are several ways to do it, and the exam tells them apart by what the scenario needs.

| Producer | Fits when |
|---|---|
| AWS SDK (`PutRecord`, `PutRecords`) | You want direct control and no added delay |
| Kinesis Producer Library (KPL) | You need high throughput and can accept buffering |
| Kinesis Agent | The data is already in log files on a Linux server |

Other AWS services can also write to a stream. The rest of this lesson covers the three above, then what goes wrong with all of them: throttling, partial failure, duplicates and order.

## PutRecord and PutRecords

`PutRecord` writes one record per HTTP request. `PutRecords` sends up to 500 records in one request, and the records may have different partition keys and so land in different shards. The whole request is capped too, partition keys included: the quotas page gives 10 MiB (some AWS pages still say 5 MB), and each record is also held to the stream's maximum record size, 1 MB by default. Fewer round trips mean higher throughput per producer, so between the two calls AWS recommends `PutRecords` for most applications. For most use cases it recommends the KPL, described below, over calling the API yourself.

The important difference is in how they fail. `PutRecord` has one record and one outcome, and a failure reaches you as an error. An error such as a timeout does not tell you that nothing was written. `PutRecords` can succeed **partly**: a record that fails does not stop the ones after it, and the call itself returns normally. The response holds one entry for each request entry, in the same order:

- a successful entry has a `SequenceNumber` and a `ShardId`;
- a failed entry has an `ErrorCode` (`ProvisionedThroughputExceededException` or `InternalFailure`) and an `ErrorMessage`;
- `FailedRecordCount` says how many failed.

Code that only catches exceptions therefore loses data without any sign of it. You have to read `FailedRecordCount` and send the failed entries again, and only those, because resending the whole batch writes the successful records twice.

```python
import random
import time
import boto3
from botocore.exceptions import BotoCoreError, ClientError

kinesis = boto3.client("kinesis")

class UnconfirmedRecords(Exception):
    def __init__(self, entries):
        super().__init__(f"{len(entries)} records not confirmed")
        self.entries = entries

def put_batch(stream_name, entries, max_attempts=5):
    """entries: dicts with Data (bytes) and PartitionKey (str), at most 500
    and within the request size limit."""
    pending = entries
    for attempt in range(max_attempts):
        try:
            response = kinesis.put_records(StreamName=stream_name, Records=pending)
        except (BotoCoreError, ClientError) as error:
            # Keep track of what earlier attempts had not yet written
            raise UnconfirmedRecords(pending) from error
        if response["FailedRecordCount"] == 0:
            return
        pending = [
            entry
            for entry, result in zip(pending, response["Records"])
            if "ErrorCode" in result
        ]
        if attempt < max_attempts - 1:
            # Random, growing pause so that throttled producers spread out
            time.sleep(random.uniform(0, 0.1 * 2**attempt))
    raise UnconfirmedRecords(pending)
```

The function keeps no shared state, so several threads can call it with their own lists. Whether it runs out of attempts or the whole call raises, the exception carries the records that were not confirmed: the caller must store or retry them, not drop them. After a raised call some of them may have been written, so a resend can duplicate them. Retry strategies in general come in "SDK calls, retries and Step Functions".

## Throttling

When writes to a shard exceed its limits, Kinesis rejects them with `ProvisionedThroughputExceededException`. Retrying with a pause deals with a short spike. A steady excess needs a change:

- **The partition key.** If one key or a few dominate, spread them out. This is the first thing to check when only some shards are throttled.
- **The number of shards.** If all shards are busy, the stream needs more capacity.
- **The request pattern.** Batching with `PutRecords` reduces the number of calls. Only aggregation, described below, reduces the number of Kinesis records counted against the 1,000 per second limit.

The CloudWatch metric `WriteProvisionedThroughputExceeded` shows write throttling; any rise from zero is worth investigating.

One rounding detail explains some surprises. For throttling, `PutRecord` rounds each record up to the next kilobyte, while `PutRecords` rounds the total of the call. Many small records cost less capacity when sent together.

## The Kinesis Producer Library

The KPL sits between your code and the API. It retries automatically, publishes CloudWatch metrics, and batches in two ways that are both on by default:

- **Collection** puts several Kinesis records into one `PutRecords` request. It saves HTTP requests.
- **Aggregation** packs several of your records (*user records*) into one Kinesis record. It gets past the limit of 1,000 records per second per shard when records are small, under 1 KB.

For example, a shard receiving 1,000 records of 512 bytes each second is at its record limit while using only half of its byte limit. Aggregated into about 10 Kinesis records, the same data is far from the record limit.

Aggregation changes what consumers see: one Kinesis record now contains several user records. The Kinesis Client Library (KCL) for Java unpacks them automatically, and Firehose does too when the stream is its source. A consumer that calls `GetRecords` itself must use the KPL's de-aggregation library. Do not assume that any other consumer unpacks them: check before turning aggregation on.

The price is delay. The KPL may hold a record for up to `RecordMaxBufferedTime`, a setting you control. A larger value packs better; an application that cannot wait should use the SDK. A put call returns at once with a `Future` that later receives the result, so check that result if you care whether the record arrived. `flushSync()` forces buffered records out and is meant for shutdown; calling it after every write adds substantial latency.

## Kinesis Agent

The Kinesis Agent is a standalone Java program for Linux servers. It watches files and sends new lines to a stream, handling file rotation, its own checkpoints and retries. You do not change the application that writes the logs, which is the clue in a scenario that says *without code changes*.

```json
{
  "flows": [
    {
      "filePattern": "/var/log/app/access.log*",
      "kinesisStream": "access-logs",
      "dataProcessingOptions": [
        { "optionName": "LOGTOJSON", "logFormat": "COMMONAPACHELOG" }
      ]
    }
  ]
}
```

It can pre-process records, for example turning CSV or common log formats into JSON, and can send to a Firehose stream too. To write to a data stream, its IAM role or credentials need permission for `PutRecords`.

Three defaults and pitfalls matter:

- `initialPosition` is `END_OF_FILE`: lines already in a file are **not** sent. Set `START_OF_FILE` to ship them.
- `partitionKeyOption` is `RANDOM`, so records are not kept in order by any business key.
- Duplicates can come from a `filePattern` that matches more than one file, or from log rotation in `copytruncate` mode.

## Duplicates and order

Suppose a `PutRecord` call times out. The producer cannot know whether Kinesis stored the record, so the safe choice is to send it again. If the first call had succeeded, the stream now holds **two records with the same data and different sequence numbers**. Kinesis does not remove duplicates for you. The AWS SDKs have their own retry behavior, so a resend can happen even if your code contains no retry.

So put your own unique identifier in the data, chosen **before the first attempt** (an order ID, or an ID generated once per event), and have consumers treat a repeated ID as already handled. The sequence number cannot serve, because each copy has its own.

Retries also affect order. When one record of a `PutRecords` call fails and later records with the same partition key succeed, the retried record ends up **behind** them in the shard. If strict order per key matters more than throughput, write with `PutRecord`, one call at a time for that key, and pass the previous sequence number as `SequenceNumberForOrdering`:

```python
last = None
for event in events_for_one_account:  # already in the right order
    extra = {"SequenceNumberForOrdering": last} if last else {}
    response = kinesis.put_record(
        StreamName="ledger",
        Data=event.payload,
        PartitionKey=event.account_id,
        **extra,
    )  # raises on failure, so later events are not sent out of turn
    last = response["SequenceNumber"]
```

This sketch assumes a single writer for each account. The parameter guarantees strictly increasing sequence numbers for the same partition key, not across keys, and `PutRecords` does not accept it.

## How the exam asks

- *"Some records never arrive and no error is logged"* with `PutRecords`: check `FailedRecordCount` and resend the failed entries. Trap: relying on exception handling alone.
- *"Highest throughput for many tiny records"*: KPL aggregation. Trap: `PutRecords` without aggregation still counts each record against the per-shard record limit.
- *"Records must be sent with minimal delay"*: the SDK rather than the KPL, because the KPL buffers.
- *"Ship log files with no code changes"*: Kinesis Agent. Trap: expecting lines already in the files to be sent with the default `END_OF_FILE`.
- *"The same event is processed twice after network errors"*: a unique ID in the data and idempotent consumers. Trap: de-duplicating on the sequence number.
- *"Writes to one account must keep their order"*: the account ID as partition key, plus sequential `PutRecord` with `SequenceNumberForOrdering`. Trap: that parameter does not order records across different keys.

## Recap

- `PutRecords` can fail partly; resend only the failed entries, with a pause and a limit.
- The KPL aggregates and collects for throughput at the cost of delay; consumers may need to de-aggregate.
- The Kinesis Agent tails files without changing the application.
- Producer retries create duplicates with different sequence numbers.
- Batch retries can reorder; sequential `PutRecord` preserves order per key.

## Sources

- [Write data to Amazon Kinesis Data Streams](https://docs.aws.amazon.com/streams/latest/dev/building-producers.html)
- [Develop producers using the Kinesis Data Streams API](https://docs.aws.amazon.com/streams/latest/dev/developing-producers-with-sdk.html)
- [Develop producers using the Kinesis Producer Library](https://docs.aws.amazon.com/streams/latest/dev/developing-producers-with-kpl.html)
- [KPL key concepts](https://docs.aws.amazon.com/streams/latest/dev/kinesis-kpl-concepts.html)
- [Write to Kinesis Data Streams using Kinesis Agent](https://docs.aws.amazon.com/streams/latest/dev/writing-with-agents.html)
- [Troubleshoot Kinesis Data Streams producers](https://docs.aws.amazon.com/streams/latest/dev/troubleshooting-producers.html)
- [Handle duplicate records](https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html)
- [Quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
