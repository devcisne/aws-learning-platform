## Ways to consume a stream

A stream consumer reads shards directly. You can write one with the AWS SDK or with the Kinesis Client Library (KCL), or let a service do the reading: AWS Lambda, Amazon Data Firehose or Amazon Managed Service for Apache Flink. Lambda's event source mapping, with its batching and error handling, is taught in "Kinesis and DynamoDB streams" in the Lambda events and errors topic, and Firehose has its own lesson here.

Two separate choices are hiding in "how do I consume": **how your code manages the reading** (raw API or KCL) and **how read throughput is allotted** (shared or enhanced fan-out). This lesson takes them in turn.

## Reading with the API

The low-level model is a pull loop, one shard at a time:

1. Call `GetShardIterator` to get a starting position in a shard.
2. Call `GetRecords` with that iterator.
3. Process the records, then use the returned `NextShardIterator` for the next call.

The iterator type sets where you start:

| Type | Starts at |
|---|---|
| `TRIM_HORIZON` | The oldest record still in the shard |
| `LATEST` | Just after the newest record, so only new ones |
| `AT_TIMESTAMP` | A point in time |
| `AT_SEQUENCE_NUMBER`, `AFTER_SEQUENCE_NUMBER` | A specific record |

A sketch of the loop, with `handle` standing for your own code:

```python
import time
import boto3

kinesis = boto3.client("kinesis")

iterator = kinesis.get_shard_iterator(
    StreamName="orders",
    ShardId="shardId-000000000000",
    ShardIteratorType="TRIM_HORIZON",
)["ShardIterator"]

while iterator:  # no next iterator: a closed shard has been read to the end
    response = kinesis.get_records(ShardIterator=iterator, Limit=100)
    for record in response["Records"]:
        handle(record["Data"])
    iterator = response.get("NextShardIterator")
    time.sleep(1)  # stay within the per-shard call limit
```

Behaviors that surprise people:

- **An empty result does not mean the end.** `GetRecords` does not block. It can return no records while there are more further along the shard, so keep looping with the next iterator.
- **Iterators expire** after 5 minutes.
- **A large response has a cost.** One call returns up to 10 MB or 10,000 records, but a shard reads at 2 MB per second, so after a 10 MB response the calls made in the next 5 seconds are throttled.

The sketch also shows what is missing: it remembers no position. After a restart it begins again at the oldest record, and it handles only one shard. Supplying those pieces is the job of the KCL.

## The Kinesis Client Library

AWS recommends the KCL over the raw API for most consumers. You write a **record processor** with your logic; the library reads the shards and hands records to it. The parts to know:

- A **worker** is a running instance of your application.
- A **lease** binds one shard to one worker. A worker can hold several leases, and each shard has one owner at a time.
- A worker runs **one record processor for each shard** it leases.
- A **checkpoint** is the position of the last record processed successfully in a shard. Your record processor decides when: it calls checkpoint after the work is safely done, and once more when its shard ends after a reshard.
- The **lease table**, in DynamoDB, stores the leases and checkpoints.

When a worker stops or fails, another takes over its leases and resumes from the checkpoint. When you add a worker, shards are rebalanced across the fleet.

The KCL therefore uses DynamoDB. KCL 3.x creates three tables per application by default (leases, worker metrics and coordinator state), so the consumer's IAM role needs DynamoDB permissions as well as Kinesis ones. Three details get tested or cause trouble:

- The **application name** names the lease table. Two different applications need different names, or they share a table.
- The tables use on-demand capacity by default. If you switch the lease table to provisioned capacity and give it too little, the consumer is throttled by DynamoDB even though the stream is fine.
- The library does not delete the tables when you retire the application.

## Failures in a KCL consumer

**Handle every exception inside `processRecords`.** If one escapes, the KCL absorbs it and, to avoid retrying forever, moves on to the next batch. The records of the failed batch are **skipped**. So catch errors yourself, and retry or set the record aside somewhere before returning.

**Expect to see records again.** A processor restarts when a worker dies, workers are added or removed, shards are split or merged, or you deploy. It resumes from the last checkpoint, so everything processed after that checkpoint is processed a second time. Checkpointing more often shrinks the repeated window but never closes it: a crash can always fall between doing the work and recording it. Make the effect repeatable, for example with output whose name is derived from the shard and the first sequence number, using a fixed number of records per output, so a rerun overwrites the same object.

**Two processors can briefly overlap.** If a worker loses the network, its shards are given to others after a failover time, while the unreachable worker may still be working. Its next checkpoint attempt raises `ShutdownException`, and it should stop cleanly.

## Shared throughput or enhanced fan-out

Consumers that poll with `GetRecords` **share** a shard's 2 MB per second and its 5 calls per second. This is the *shared fan-out* model, and it is pull based. Adding consumers takes capacity from the others: average propagation delay is about 200 ms with one consumer and about 1,000 ms with five.

With **enhanced fan-out**, you register a consumer on the stream and it gets **its own** 2 MB per second per shard. Kinesis pushes records to it over HTTP/2 through `SubscribeToShard`, typically with about 70 ms delay, and adding consumers does not slow the existing ones.

| | Shared | Enhanced fan-out |
|---|---|---|
| Throughput | 2 MB/s per shard, split | 2 MB/s per shard, per consumer |
| Delivery | Consumer pulls | Kinesis pushes |
| Typical delay | 200 to 1,000 ms | 70 ms |
| Extra charge | None | Per data retrieved and consumer-shard hour |

**Know what the KCL does here.** With version 2.0 or later, the KCL sets the consumer up to use enhanced fan-out, so a KCL application is not automatically a shared, free reader: it counts as a registered consumer and carries the extra charge. The KCL can also build shared-throughput consumers, so if that is what you want, configure it.

A stream allows 20 registered consumers, or 50 with the On-demand Advantage mode. Choose enhanced fan-out when several applications read the same stream or a consumer needs very low delay. With one or two consumers that tolerate a few hundred milliseconds, shared throughput is cheaper.

Adding shards also raises total read capacity, and AWS lists it as a remedy when several consumers together exceed the per-shard read limit. But the consumers still share each shard. Prefer fan-out when the trouble is the **number of readers** or their delay, and more shards when the stream itself carries **more data** than its shards can take.

## When a consumer falls behind

Watch the stream metric `GetRecords.IteratorAgeMilliseconds`, or the KCL's `MillisBehindLatest` per shard. Both show how far behind the newest data the reader is.

- A **sudden jump** usually points to something transient, such as failing calls to a downstream system.
- A **steady climb** means processing cannot keep pace: slow or blocking record logic, too little CPU or memory, or not enough shards for the parallelism you need.

Read throttling is a separate signal: `ReadProvisionedThroughputExceeded` means readers are asking for more than the shard allows.

If the age passes about half the retention period, records may expire unread. Raising the retention period is a stopgap that protects data while you fix the cause.

## How the exam asks

- *"Adding a second and third consumer made everyone slow or throttled"*: enhanced fan-out. Trap: polling more often, which spends the shared call limit faster.
- *"Coordinate many instances across shards and resume after failure"*: the KCL. Trap: assigning shards by hand with `GetRecords`.
- *"The KCL application is throttled but the stream is not"*: the DynamoDB lease table is short of capacity.
- *"Records are skipped"* with the KCL: an unhandled exception in `processRecords`. Trap: assuming the batch will be retried.
- *"Records are processed twice after a deployment"*: expected with checkpoints; make processing idempotent.
- *"`GetRecords` returns empty although data exists"*: keep calling with `NextShardIterator`.

## Recap

- The raw API is a per-shard loop; you manage position, shards and failures.
- The KCL gives each shard one lease holder, keeps checkpoints in DynamoDB and fails over.
- Exceptions that escape `processRecords` skip records; checkpoints allow repeats.
- Shared readers split 2 MB per second per shard; enhanced fan-out gives each its own, and KCL 2.0 and later uses it unless configured otherwise.
- Rising iterator age means falling behind; retention is the deadline.

## Sources

- [Read data from Kinesis data streams](https://docs.aws.amazon.com/streams/latest/dev/building-consumers.html)
- [Develop shared-throughput consumers with the AWS SDK for Java](https://docs.aws.amazon.com/streams/latest/dev/developing-consumers-with-sdk.html)
- [Develop enhanced fan-out consumers with dedicated throughput](https://docs.aws.amazon.com/streams/latest/dev/enhanced-consumers.html)
- [KCL concepts](https://docs.aws.amazon.com/streams/latest/dev/kcl-concepts.html)
- [DynamoDB metadata tables and load balancing in KCL](https://docs.aws.amazon.com/streams/latest/dev/kcl-dynamoDB.html)
- [Handle duplicate records](https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html)
- [Troubleshoot Kinesis Data Streams consumers](https://docs.aws.amazon.com/streams/latest/dev/troubleshooting-consumers.html)
- [Quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
