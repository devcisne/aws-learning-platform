## Two capacity modes

A table's capacity mode decides how throughput is managed and how you pay.

**On-demand** is the default, and the one AWS recommends for most workloads. You do not specify throughput. You pay per read and write request, and nothing for throughput while there is no traffic.

**Provisioned** mode asks you to state the reads and writes per second you need. You pay by the hour for what you **provisioned**, whether or not you use it. It suits steady traffic with predictable growth that you can forecast, and gives more predictable cost.

| | On-demand | Provisioned |
| --- | --- | --- |
| You set | Nothing (optional maximums) | Read and write capacity |
| You pay for | Requests made | Capacity provisioned |
| Fits | Unknown or variable traffic | Steady, forecastable traffic |

You can change mode on an existing table. From provisioned to on-demand you can switch up to **four times in a rolling 24 hours**; from on-demand to provisioned, at any time. Secondary indexes use the same mode as their table.

## Capacity units

Both modes count the same way. Provisioned mode calls them **capacity units** (RCU and WCU) and on-demand calls them **request units**.

| Operation on one item | Units |
| --- | --- |
| Strongly consistent read, per 4 KB | 1 read unit |
| Eventually consistent read, per 4 KB | 0.5 read units |
| Transactional read, per 4 KB | 2 read units |
| Standard write, per 1 KB | 1 write unit |
| Transactional write, per 1 KB | 2 write units |

A capacity of one unit means that much **per second**. So 1 RCU is one strongly consistent read per second, or two eventually consistent ones, of an item up to 4 KB. The sizes are binary: 1 KB is 1,024 bytes.

## The arithmetic

Work in three steps, in this order:

1. Round the item size **up** to the next multiple of 4 KB for reads, or 1 KB for writes, and divide. That gives the units for one operation.
2. Adjust for the type: halve for eventually consistent reads, double for transactions.
3. Multiply by operations per second.

Round per item first. Rounding after multiplying gives the wrong answer. If a question gives a rate per minute, convert it to per second before step 3.

**Reads.** 100 reads per second of 6 KB items:

- 6 KB rounds up to 8 KB, which is 2 units.
- Strongly consistent: 2 × 100 = **200 RCU**.
- Eventually consistent: half, **100 RCU**.
- Transactional: double, **400 RCU**.

**Writes.** 50 writes per second of 2.5 KB items:

- 2.5 KB rounds up to 3 KB, which is 3 units.
- Standard: 3 × 50 = **150 WCU**.
- Transactional: **300 WCU**.

A small item never costs less than a whole step: 512-byte items written 100 times per second need 100 WCU, not 50.

An `UpdateItem` is charged for the **whole item**, taking the larger of its size before and after, even if it changes one small attribute. A `PutItem` that replaces an item is charged for the larger of the old and new item.

### A Query rounds the total

A `Query` against a table or index adds up the sizes of **all the items it reads**, before any filter, and then rounds the total up to 4 KB. A query on a global secondary index that matches eight entries of 2,000 bytes reads 16,000 bytes, which rounds to 16 KB: 2 units, since these indexes are read only with eventual consistency. The same total read with strong consistency from a table would be 4 units. One exception: when a query on a local secondary index has to fetch attributes from the table, each fetched item is rounded up to 4 KB on its own, in addition to the rounded total of the index entries. Reading items one at a time rounds each one up on its own. `BatchGetItem` saves round trips, but it performs individual `GetItem` operations on your behalf, so it does not add sizes together the way a `Query` does.

### What does not reduce read cost

A **projection expression** returns fewer attributes and costs the same, because capacity is based on item size, not on what is sent back. A **filter expression** also costs the same, because it discards items after they have been read.

### Costs people forget

- **Failed conditional writes** still consume write capacity, based on the existing item's size (at least 1 unit).
- **Canceled transactions** consume the capacity of what they attempted.
- **Secondary indexes** add write cost whenever a write affects them.

To see what a request really cost, set `ReturnConsumedCapacity` to `TOTAL`, or to `INDEXES` for a breakdown by table and index. A write that fails its condition reports nothing, even though it was charged.

## How on-demand scales

On-demand follows your traffic, but not without bound and not instantly to any level. A new on-demand table can sustain up to **4,000 writes and 12,000 reads per second**. After that, it instantly accommodates up to **double the previous peak**. If your peak was 50,000 reads per second, it can take 100,000; once you sustain 100,000, that becomes the new peak, and the ceiling moves to 200,000.

For traffic beyond double the previous peak, DynamoDB adds capacity as volume grows, but you can be **throttled if you exceed double the peak within 30 minutes**. Before a known surge, such as a product launch, either spread the growth over at least 30 minutes or **pre-warm** the table. Once a table has scaled out, it can reach the same throughput again without throttling.

You can also set an optional **maximum throughput** on an on-demand table or global secondary index to cap cost. Requests above it are throttled, which is the point, and also a possible cause when an on-demand table throttles unexpectedly.

## Provisioned mode with auto scaling

With **auto scaling** you set a minimum, a maximum and a **target utilization** (70% is recommended), for a table and for each global secondary index. Application Auto Scaling watches consumption through CloudWatch alarms and adjusts capacity up or down.

It reacts, it does not predict. Scaling is triggered after consumption breaches the target for two consecutive minutes, and the alarms can add a few minutes of delay. A spike lasting seconds is over before auto scaling acts. A target below 100% leaves headroom for exactly this reason. Capacity can never pass the maximum you set, so a table stuck at its maximum throttles like any other.

```bash
aws dynamodb update-table \
  --table-name Orders \
  --provisioned-throughput ReadCapacityUnits=200,WriteCapacityUnits=150
```

A manual change like this is useful around a planned event: raise write capacity for a bulk load, then lower it. You can increase capacity as often as you like. Decreases are limited per day.

## Burst and adaptive capacity

Two mechanisms absorb imperfect traffic.

**Burst capacity** saves up to five minutes (300 seconds) of unused read and write capacity and spends it on short spikes. It is a cushion, not something to plan on: DynamoDB can also use it for background work, and the details can change.

**Adaptive capacity** handles uneven access. It raises the throughput of a busy partition automatically, at no cost and with nothing to enable, as long as traffic stays within the table's total capacity and the partition maximum. It can also isolate a very hot item on its own partition, and can split a busy item collection by sort key. Even then, a single **item** is limited to what one partition can do: 3,000 RCU and 1,000 WCU per second.

So adaptive capacity fixes "this partition needs more than its equal share". It cannot fix "this one item needs more than a partition can give". For a table with 400 WCU over four partitions, a partition that needs 150 WCU gets it; a single item that needs 1,500 writes per second does not, whatever the table has.

The items under one partition key value are not necessarily held to that limit together, because the collection can be split. It is not split when the table has a local secondary index, and splitting does not help when the traffic follows a sort key that only increases or decreases, as timestamps do.

## Account quotas

By default, a table (and each of its global secondary indexes) can reach **40,000 read and 40,000 write units**. Provisioned mode also has an account total per Region of 80,000 of each, shared by all provisioned tables and indexes; on-demand tables have no account-level quota. These are defaults that can be raised through a quota increase, unlike the per-partition maximum.

## How the exam asks

- *Calculate RCU or WCU.* Watch for "eventually consistent", "transactional", item sizes that need rounding, and rates given per minute.
- *"Traffic is unpredictable" or "the team must not do capacity planning."* On-demand.
- *"Traffic is steady and known" and cost matters.* Provisioned, usually with auto scaling.
- *"A spike of a few seconds is throttled despite auto scaling."* Auto scaling is too slow for it.
- *"An on-demand table throttles during a launch."* Read the throttling reason first. If traffic went past double the previous peak within 30 minutes, pre-warm; a hot key or a configured maximum needs another fix.

The traps:

- Rounding the total instead of each item.
- Using a projection or filter expression to save read capacity.
- Believing on-demand can never throttle.
- Raising table capacity to fix a single hot item or key.

## Recap

- 1 RCU: one strong or two eventual reads of 4 KB per second. 1 WCU: one write of 1 KB per second. Transactions double both.
- Round each item up, adjust for type, multiply by rate. A `Query` rounds the sum of what it reads (LSI fetches are rounded item by item).
- On-demand: 4,000 writes and 12,000 reads for a new table, instant up to double the previous peak.
- Auto scaling follows a target after a sustained breach; burst capacity (up to 300 seconds) covers short spikes.
- Adaptive capacity helps hot partitions, but one item never exceeds the partition maximum.

## Sources

- [DynamoDB throughput capacity](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html)
- [Provisioned capacity mode](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/provisioned-capacity-mode.html)
- [On-demand capacity mode](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/on-demand-capacity-mode.html)
- [Burst and adaptive capacity](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html)
- [Constraints in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
- [Quotas in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ServiceQuotas.html)
- [Using global secondary indexes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GSI.html)
- [DynamoDB read and write operations](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/read-write-operations.html)
- [Working with items and attributes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html)
- [Transactions: how it works](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
- [Using projection expressions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ProjectionExpressions.html)
