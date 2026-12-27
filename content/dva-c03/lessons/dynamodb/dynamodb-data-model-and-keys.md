## Tables, items and attributes

A DynamoDB **table** holds **items**, and an item is a set of **attributes**. An item is roughly a row and an attribute a column, with one important difference: apart from the key, a table has no schema. You do not declare attributes or their types in advance, and two items in the same table can carry completely different ones. There is no practical limit on the number of items or the size of a table.

An attribute value is a **scalar** (a single value such as a string or a number), a **set**, or a **document** type (a list or a map, which can nest up to 32 levels deep). An empty set is not allowed, although empty lists and maps are.

One item can be at most **400 KB**, and that total counts the attribute **names** as well as the values. Long, descriptive names repeated in millions of items take up room and, as the next lesson shows, capacity is measured from item size.
## The primary key

The primary key is the part of the schema you must define when you create a table. It identifies each item uniquely, and it decides how you can get the data back. There are two kinds.

| Kind | Made of | Uniqueness rule |
| --- | --- | --- |
| Simple | Partition key | No two items share the value |
| Composite | Partition key and sort key | The pair is unique |

Key attributes must be scalars of type **string, number or binary**. A partition key value can be up to 2,048 bytes and a sort key value up to 1,024.

With a composite key, many items can share a partition key value as long as their sort keys differ. Those items form an **item collection**. They are kept close together, ordered by sort key, so one request can return all of them or a range of them.

To read or write one item, you supply the **entire** primary key. Knowing only the partition key of a table with a composite key is not enough for `GetItem`, `UpdateItem` or `DeleteItem`. It is enough for a `Query`, which returns the collection.

## Choosing a sort key

The sort key is how you model one-to-many relationships. In an orders table with `CustomerId` as partition key, a sort key holding the order date lets you fetch one customer's orders between two dates, in order, without touching anyone else's. If two orders could carry the same date, the pair would not be unique, so you would make the sort key more specific, for instance by appending the order number to the timestamp.

Ordering follows the data type. Numbers sort numerically. Strings sort by their UTF-8 bytes, so `"1000"` comes before `"5"` unless you pad numbers with leading zeros. ISO-style timestamps such as `2026-12-25T10:30:00Z` work well as strings because, written in one consistent format, their text order is also their time order.

A table has exactly one primary key. When the application needs to look up the same data by other attributes, the answer is a secondary index, covered two lessons from here.

## Partitions

DynamoDB stores a table in **partitions**, pieces of SSD storage replicated across Availability Zones in the Region. It manages them for you: it adds them when you raise throughput beyond what the current ones support, or when one fills up, and the table stays available while it does.

To place an item, DynamoDB runs the partition key value through a hash function, and the result picks the partition. This has two consequences you can reason from:

- A request that names the partition key goes straight to where the data is.
- Items with different partition key values are not stored in any useful order. A scan returns partition key values in no sorted order, and a query cannot ask for a range of them.

A large item collection can be split across several partitions when that is needed for storage or throughput. **A local secondary index prevents that split.** A table with one keeps each collection in a single partition and limits it to 10 GB.

## Why the partition key matters so much

Each partition is designed to serve at most **3,000 read units and 1,000 write units per second**. A single item can never get more than that. A group of items sharing a partition key value can, when DynamoDB is able to split the collection by sort key. A local secondary index prevents the split, and splitting does not help traffic that follows an ever-increasing sort key such as a timestamp. A read unit is one strongly consistent read of up to 4 KB, and a write unit is one write of up to 1 KB.

A table can have plenty of total capacity and still throttle, because the limit applies to each partition. If most traffic hashes to one partition (a **hot partition**), the others sit idle while that one rejects requests. Raising the table's capacity does not raise the per-partition maximum.

So design for **uniform activity across partition keys**. A good partition key has many distinct values relative to the number of items, and requests are spread over them. Compare:

- `userId` or `orderId`: many values, traffic spread out. Usually good.
- `status` with the values `OPEN` and `CLOSED`: two values, so all the traffic lands on at most two keys.
- Today's date: many values over a year, but every write today goes to the same one.

The last case is the subtle one. High cardinality in total does not help if the traffic at any moment concentrates on one value.

## Write sharding

When the natural key is hot and you cannot change what it means, you can **expand the key space** by adding a suffix, so that one logical key becomes many physical ones.

**Random suffix.** Write to `2026-12-25.1` through `2026-12-25.200`, picking the number at random. Writes spread well. Reading everything for a day now takes 200 queries, one per suffix, and your code merges the results. Reading one particular item is awkward because you do not know which suffix it received.

**Calculated suffix.** Derive the number from something you will know at read time, such as the order ID:

```python
import hashlib

def partition_key(day: str, order_id: str, shards: int = 200) -> str:
    digest = hashlib.sha256(order_id.encode()).digest()
    suffix = int.from_bytes(digest[:8], "big") % shards + 1
    return f"{day}.{suffix}"

key = {"pk": partition_key("2026-12-25", "A-1001"), "sk": "A-1001"}
table.put_item(Item={**key, "total": 42})
table.get_item(Key=key)
```

Now a single `GetItem` works again, because reader and writer compute the same key. Listing a whole day still needs one query per suffix. The calculation should spread the IDs fairly evenly over the suffixes, and it must give the same answer everywhere: Python's built-in `hash()` of a string changes from one process to the next, so it will not do. The function must also stay stable: changing the formula or the shard count means readers look for old items in the wrong place.

Sharding trades read effort for write throughput. It is worth it for a write-heavy key, and it is pointless overhead for a key that stays within one partition's limits.

## Read consistency

DynamoDB keeps several copies of your data, and a read can be served before a recent write has reached the copy it hits.

- **Eventually consistent** (the default): may return slightly old data. It costs half as much.
- **Strongly consistent** (`ConsistentRead=True`): reflects all successful writes made before it.

```python
response = table.get_item(Key={"pk": "cust#7", "sk": "profile"},
                          ConsistentRead=True)
```

Both are **read-committed**: you never see data from a write that did not succeed. Neither one stops the item from changing right after you read it, which is why a safe read-then-write needs a condition on the write.

Strong consistency is available on tables and local secondary indexes. It is **not** available on global secondary indexes or streams. If a requirement says a read must see the latest write, a design that reads through a global secondary index cannot meet it.

Global tables replicate a table to other Regions. By default, replication between Regions is eventually consistent, typically within a second. There is also a mode with strong consistency across Regions, in which a change is synchronously replicated to another Region before the write returns.

## How the exam asks

- *"Choose a partition key."* Look for the attribute with many distinct values and evenly spread requests. Status flags, categories and today's date are the usual wrong answers.
- *"Throttling although the table has spare capacity."* A hot partition in the table or in a global secondary index, or an index without enough write capacity holding back table writes (back-pressure). The exception names the resource and the reason. A hot partition needs requests spread differently: a better key or write sharding.
- *"Items must be retrieved for one customer over a time range."* A composite key with the time in the sort key.
- *"The application must read what it just wrote."* A strongly consistent read on the table.

The traps:

- Thinking a large number of distinct values is all that matters. What counts is how traffic spreads at a given moment.
- Expecting `GetItem` to work with half of a composite key.
- Adding a random suffix when the application must fetch single items directly. Use a calculated one.
- Asking for a strongly consistent read from a global secondary index.

## Recap

- The primary key is a partition key, optionally with a sort key; you need all of it to address one item.
- The partition key is hashed to choose a partition; the sort key orders items within a collection.
- A partition serves up to 3,000 read units and 1,000 write units per second.
- Spread traffic across many key values; shard hot keys, with calculated suffixes if you must read single items.
- Reads are eventually consistent unless you ask otherwise, and global secondary indexes cannot do anything else.

## Sources

- [Core components of Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.CoreComponents.html)
- [Partitions and data distribution](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.Partitions.html)
- [DynamoDB read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html)
- [DynamoDB burst and adaptive capacity](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html)
- [Partition key design](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html)
- [Using write sharding](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html)
- [Scanning tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html)
- [Constraints in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
- [Quotas in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ServiceQuotas.html)
- [Local secondary indexes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/LSI.html)
