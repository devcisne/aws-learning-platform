## DynamoDB Streams

A **stream** is a time-ordered log of the changes to a table's items, kept for **24 hours**. Turning it on lets other code react to writes without the writer knowing about it, and, because the stream is written asynchronously, without affecting the table's performance.

You choose what each record carries with the **view type**: `KEYS_ONLY`, `NEW_IMAGE`, `OLD_IMAGE` or `NEW_AND_OLD_IMAGES`. Pick by what the consumer must do: auditing what changed needs both images, while invalidating something by ID needs only keys. The view type cannot be edited; you disable the stream and create a new one, which gets a new ARN.

The guarantees to remember:

- Each change appears once in the stream.
- Changes to **one item** appear in the order they happened. Order across different items, even ones that share a partition key, is not guaranteed.
- A `PutItem` or `UpdateItem` that changes nothing writes no record.
- A transaction's changes are not delivered as a unit: its records can arrive at different times, mixed with others.

Appearing once in the stream does not mean processed once. A Lambda event source mapping processes each event **at least once**, so a consumer must be **idempotent**.

The stream is divided into shards that follow the table's partitions and are created automatically. It has its own endpoint, and the SDKs provide a separate client for it. Plan for at most **two** consumers reading a shard (one for a global table), or reads are throttled.

The usual consumer is a Lambda function. How Lambda batches records, retries failures and isolates a bad one is taught in "Kinesis and DynamoDB streams", in the Lambda events and errors topic.

## Time to Live

**TTL** deletes items that have expired, without consuming write throughput. You enable it on the table and name one attribute that holds the expiry time.

That attribute must be a **Number** containing a Unix epoch time **in seconds**. A date string, or a value of another type, is ignored. A value in milliseconds is a number, but read as seconds it means a time far in the future.

```python
import time

sessions.put_item(Item={
    "UserId": "u-4",
    "SessionId": "s-81",
    "expiresAt": int(time.time()) + 3600,
})
```

Deletion is **not immediate**. Expired items are typically removed within a few days. Until then they are still in the table: reads, queries and scans can return them, and they can still be updated. So if expiry matters to correctness, check it yourself. A filter expression hides them from a query or scan:

```python
from boto3.dynamodb.conditions import Attr, Key

response = sessions.query(
    KeyConditionExpression=Key("UserId").eq("u-4"),
    FilterExpression=Attr("expiresAt").gt(int(time.time())),
)
```

Follow pagination as usual, since the filter can empty a page. `GetItem` takes no filter, so compare the attribute in code.

Setting a later expiry, or removing the attribute, before the deletion happens keeps the item. When you update an item that might have just been deleted, add a condition such as `attribute_exists(SessionId)`, or `UpdateItem` will create it again.

TTL deletions are removed from secondary indexes like any delete and appear in the stream marked as performed by the DynamoDB service. That is how you archive expired data: a stream with `OLD_IMAGE` or `NEW_AND_OLD_IMAGES`, so that the record contains the deleted item, plus a Lambda function filtered to those records. In a global table the deletes are replicated, and the replicated ones consume write capacity in the other Regions. The service marker is set only in the Region where TTL deleted the item, not on the replicated deletes.

## DAX

**DynamoDB Accelerator (DAX)** is an in-memory, write-through cache for DynamoDB. It is meant for read-heavy applications that need faster responses than the table gives, or that read the same items repeatedly and would otherwise consume table capacity each time. You use the **DAX client** and point it at the cluster endpoint; the data operations stay the same.

A cluster runs inside a **VPC**, with access controlled by security groups. It has one primary node and up to ten read replicas, and at least three nodes across Availability Zones are recommended for availability. Table management calls such as `CreateTable` go to DynamoDB directly.

It keeps two independent caches:

| Cache | Holds results of | Keyed by |
| --- | --- | --- |
| Item cache | `GetItem`, `BatchGetItem` | Primary key |
| Query cache | `Query`, `Scan` | The request parameters |

On a hit, DynamoDB is not contacted. On a miss, DAX reads the table with an eventually consistent read, stores the result and returns it. Entries expire after a TTL (5 minutes by default for the item cache) or are evicted as least recently used. A TTL of zero means different things for the two: item cache entries are then refreshed only by eviction or a write-through, while query results are not cached at all. This TTL is a cache setting and has nothing to do with table TTL.

**Writes through DAX** go to the table first and then update the item cache, so reading that item back through DAX shows the new value once the nodes have replicated it. Three gaps remain, and exam scenarios are built on them:

- A write made **directly to DynamoDB** leaves the old item cached until it expires or is evicted.
- **Item writes do not update the query cache.** A repeated `Query` can return the old result set until its TTL ends, even though `GetItem` shows the new item.
- DAX also caches **"not found"** results, so an item created behind its back can stay invisible.

A `TransactWriteItems` call sent through DAX also ends up in the item cache: after the write, DAX reads the items back in the background with `TransactGetItems`, which consumes extra read capacity.

**Strongly consistent reads** pass through to DynamoDB and are not cached, so DAX gives them no benefit. The same applies to `TransactGetItems`. DAX fits applications that tolerate eventually consistent data. It does not suit write-heavy loads: a write through it has an extra network hop, and bulk loading fills the cache with items nobody reads. For those, write directly to the table ("write-around") and accept that the cache can be stale.

A DAX node that receives more requests than it can handle returns `ThrottlingException`. Watch the `ThrottledRequestCount` metric, and scale the cluster if it recurs.

## Throttling

DynamoDB throttles to protect performance or to control cost. The exception says why and names the table or index in its `ResourceArn`, and CloudWatch has matching metrics. Start by finding out which of these happened:

| Cause | Mode | Usual fix |
| --- | --- | --- |
| Partition (key range) limit | Either | Spread the keys; shard |
| Provisioned capacity exceeded | Provisioned | Raise capacity or the auto scaling maximum |
| Table throughput quota | On-demand | Request a quota increase |
| Configured maximum throughput | On-demand | Raise the maximum |

For a short, occasional spike, **retry with exponential backoff**: a little time and burst capacity are enough. For sustained excess, retries only delay the failure.

### GSI back-pressure

A global secondary index is updated from table writes. If the index cannot absorb them, DynamoDB throttles the **table** write, even when the table has capacity to spare. The exception's `ResourceArn` points at the index, which is the clue.

It can happen for different reasons. The index may have too little write capacity (`ProvisionedThroughputExceededException`, reason `IndexWriteProvisionedThroughputExceeded`). Or the index may have a **hot partition** of its own (`ThrottlingException`, reason `IndexWriteKeyRangeThroughputExceeded`), because its partition key spreads worse than the table's. A table keyed by customer ID with an index keyed by order status is the classic case. Adding index capacity addresses the first. The second needs writes spread over the index's keys, usually through a key with more distinct and evenly used values.

## How the exam asks

- *"React to item changes without changing the application that writes."* Streams with Lambda.
- *"Remove old data automatically, at no write cost."* TTL, with a Number in epoch seconds.
- *"Expired items still appear."* Deletion lags; filter them out.
- *"Repeated reads need lower latency with minimal code change."* DAX.
- *"Writes to a table are throttled but the table has capacity."* A GSI, or a hot key.

The traps:

- Storing TTL as a date string or in milliseconds.
- Using DAX when reads must be strongly consistent.
- Expecting a `Query` through DAX to reflect a write just made.
- Raising table capacity to fix an index's hot partition.

## Recap

- Streams: 24 hours, ordered per item, view type fixed once set; consumers must be idempotent.
- TTL: epoch seconds, deletes within days without write throughput, filter until then.
- DAX: VPC cluster, separate item and query caches, strong reads pass through.
- Throttling: find the reason and resource first; back off for spikes, fix keys or capacity for sustained load.
- A starved or hot GSI throttles table writes.

## Sources

- [Change data capture for DynamoDB Streams](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Streams.html)
- [DynamoDB Streams and Lambda triggers](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Streams.Lambda.html)
- [Using Lambda with DynamoDB](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html)
- [Using time to live](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)
- [DynamoDB Streams and Time to Live](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/time-to-live-ttl-streams.html)
- [DAX: how it works](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.concepts.html)
- [DAX and DynamoDB consistency models](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html)
- [Transactions: how it works](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
- [Troubleshooting throttling](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TroubleshootingThrottling.html)
- [GSI write throttling and back-pressure](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/gsi-throttling.html)
- [Constraints in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
- [Best practices for querying and scanning](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-query-scan.html)
