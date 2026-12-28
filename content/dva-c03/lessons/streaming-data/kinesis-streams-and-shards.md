## What a data stream is for

Amazon Kinesis Data Streams collects a continuous flow of records, such as clickstream events, application logs, market data or orders, and makes them available to consumers within about a second of being written. **Producers** write records. **Consumers** read them and do something: update an aggregate, raise an alert, load a database.

What sets a stream apart is that reading does not remove anything. A record stays in the stream for the **retention period**, however many applications have read it. Three consequences follow, and most exam scenarios rest on one of them:

- Several applications can consume the same records independently and at the same time. A billing consumer and an analytics consumer each see every record.
- A consumer that fails, or a new one that you add later, can read older records again, as long as they have not expired.
- Each consumer is responsible for knowing how far it has read.

A queue works the other way round: a consumer takes a message, processes it and removes it. When each item is an independent unit of work for one group of workers, that is usually the simpler tool. When records must be read in order, replayed, or read by several applications, think of a stream. SQS has its own topic. Kinesis Data Streams can also deliver records through a queue for independent processing, on On-demand streams only, but the classic exam picture is the stream read shard by shard.

## Records, partition keys and shards

A stream is made of **shards**. A shard is an ordered sequence of records and also the unit of capacity, so the number of shards decides how much the stream can take.

A **record** has three parts:

| Part | Set by | Meaning |
|---|---|---|
| Data blob | Producer | Bytes that Kinesis never inspects or changes |
| Partition key | Producer | A string of up to 256 characters that picks the shard |
| Sequence number | Kinesis | The record's position in its shard |

The blob can be up to 1 MB by default, and you can raise a stream's maximum record size to 10 MiB. Because Kinesis does not interpret the bytes, the producer and the consumers must agree on the format, for example UTF-8 encoded JSON:

```python
import json
import boto3

kinesis = boto3.client("kinesis")

order = {"orderId": "o-1001", "customerId": "c-42", "total": 37.5}
response = kinesis.put_record(
    StreamName="orders",
    Data=json.dumps(order).encode("utf-8"),
    PartitionKey=order["customerId"],
)
print(response["ShardId"], response["SequenceNumber"])
```

Kinesis runs an MD5 hash over the partition key, which gives a 128-bit number. Each shard owns a range of those numbers, and the record goes to the shard whose range contains it. Two things follow directly:

- **The same partition key always lands in the same shard** (until you reshard, which moves the ranges). That is how you keep related records together and in order.
- **Different keys can share a shard.** A shard is not a key; it holds every key whose hash falls in its range.

## Ordering

Order exists **within a shard**, not across the stream. Records read from a shard come back strictly ordered by sequence number. There is no ordering between two shards, so if customer A's event and customer B's event sit in different shards, the stream does not say which came first.

The design question is therefore: *what must stay in order?* Use that as the partition key. If each account's transactions must be processed in sequence, the key is the account ID. You do not need one shard per account, only that each account always hashes to one place.

Sequence numbers are not an index. They generally increase over time for the same partition key, but you cannot use them to look up a subset of data. To separate data sets, use partition keys or separate streams.

## Choosing keys and avoiding hot shards

Each shard has fixed limits:

| Per shard | Limit |
|---|---|
| Writes | 1 MB per second and 1,000 records per second |
| Reads with `GetRecords` | 2 MB per second and 5 calls per second |

The write figure includes partition keys. Whichever write limit you reach first applies: large records hit the megabyte limit, while very small records hit the record count.

Capacity is per shard, so it only helps if the traffic spreads. You want many more distinct partition keys than shards. If one key, or a few, carry most of the traffic, one **hot shard** is throttled while the others sit idle, and the stream-wide average looks healthy. A key such as a country code, a status or today's date causes exactly this. A high-cardinality key such as a device ID or session ID spreads the load.

One case cannot be fixed by adding shards: a **single key** whose traffic exceeds what one shard accepts. Every record with that key has the same hash, so it always goes to one shard. You have to change the key, which also changes which records are kept in order.

## Capacity modes

A stream runs in one of two modes.

In **provisioned** mode you choose the number of shards and pay for each by the hour. Capacity is the sum of the shards, and you change it by resharding. It suits predictable traffic, or cases where you want fine control over how data is spread. For the documented sizing formula, first round the average record size up to the next 1 KB, then multiply by records per second to get the write rate. The shard count is:

```text
shards = ceiling(max(write KiB per second / 1024,
                     total read KiB per second / 2048))
```

The total read rate is the write rate multiplied by the number of consumers that share read throughput. For example, 3 MiB per second in, read by three such consumers, needs 9 MiB per second of reads: 3 shards for writes, 5 for reads, so 5 shards. The formula is about bytes, so also check that the record count stays under 1,000 per second per shard.

In **On-demand** mode Kinesis manages the shards and you pay by the data written and read. A new On-demand stream starts with 4 MB per second of write throughput and scales with traffic. It accommodates up to double the peak write throughput seen in the previous 30 days. A jump to more than double that peak within 15 minutes can still be throttled, and the producer must retry. On-demand also does not remove the single-key limit: a key that alone exceeds 1 MB or 1,000 records per second is still throttled.

So On-demand fits unpredictable traffic with no capacity planning, and provisioned fits steady, forecastable traffic. You can switch a stream between them twice in 24 hours without disrupting producers or consumers.

## Retention and encryption

Retention is **24 hours by default** and can be raised to 8,760 hours (365 days); retention beyond the default costs extra.

```bash
aws kinesis increase-stream-retention-period \
  --stream-name orders --retention-period-hours 72
```

Retention is your recovery window. If a consumer has a bug or its downstream database is down for longer than the window, the unread records become inaccessible. Raising retention buys time for consumers that have fallen behind. Lowering it makes older records inaccessible almost immediately, so treat that call with care.

Server-side encryption with AWS KMS encrypts records as producers write them. Producers and consumers of an encrypted stream also need permission to use the KMS key. Without it they get a KMS permission error, even if their Kinesis permissions are correct.

## How the exam asks

- *"Several applications must each process every record"* or *"we must be able to reprocess yesterday's data"*: a data stream, with enough retention. A queue that deletes on processing does not fit.
- *"Events for one device must be processed in order"*: use the device ID as the partition key. Trap: a single shard does give total order, but caps the whole stream at one shard's throughput.
- *"Writes are throttled although total throughput is below capacity"*: a hot shard from a poor partition key. Trap: adding shards does nothing for one very busy key.
- *"Unpredictable traffic, no capacity management"*: On-demand. Trap: it does not mean that throttling is impossible, so producers still retry.
- *"Records disappear before a slow or broken consumer reads them"*: increase the retention period. Trap: more shards do not bring back expired records.
- Trap: expecting order across shards. Kinesis promises it only within a shard.

## Recap

- A stream keeps records for the retention period; reading does not delete them.
- The MD5 hash of the partition key picks the shard, and order holds only within a shard.
- Per shard: 1 MB or 1,000 records per second in, 2 MB per second out on shared reads.
- Use many distinct keys; one overloaded key cannot be split.
- Provisioned: you manage shards. On-demand: Kinesis does, within limits on sudden growth.
- Retention is 24 hours by default, up to 365 days.

## Sources

- [What is Amazon Kinesis Data Streams?](https://docs.aws.amazon.com/streams/latest/dev/introduction.html)
- [Amazon Kinesis Data Streams terminology and concepts](https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html)
- [Quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
- [Choose the right mode to stream in](https://docs.aws.amazon.com/streams/latest/dev/how-do-i-size-a-stream.html)
- [Change the data retention period](https://docs.aws.amazon.com/streams/latest/dev/kinesis-extended-retention.html)
- [Develop producers using the Kinesis Data Streams API](https://docs.aws.amazon.com/streams/latest/dev/developing-producers-with-sdk.html)
- [Troubleshoot Kinesis Data Streams producers](https://docs.aws.amazon.com/streams/latest/dev/troubleshooting-producers.html)
