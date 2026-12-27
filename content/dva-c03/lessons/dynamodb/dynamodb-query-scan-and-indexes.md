## Query and Scan

`GetItem` fetches one item by its full key. To fetch many, the two main tools are `Query` and `Scan`, and their costs are very different.

A **Query** takes exactly one partition key value and returns the items that have it. You can narrow the result with a condition on the sort key, such as a range or a prefix. It works within one item collection. Results come back in sort key order, ascending by default; set `ScanIndexForward` to `False` for descending, which gives "latest first" when the sort key is a timestamp.

A **Scan** reads **every item** in the table or index, then optionally discards the ones you did not want. It slows down as the table grows and can use up a table's provisioned throughput in one operation.

```python
from boto3.dynamodb.conditions import Key

response = table.query(
    KeyConditionExpression=Key("CustomerId").eq("c-7")
    & Key("OrderDate").between("2026-12-01", "2027-01-01"),
    ScanIndexForward=False,
)
```

The upper bound is the day after the range on purpose. Strings compare byte by byte, so an end of `2026-12-31T23:59:59Z` would leave out `2026-12-31T23:59:59.500Z`, and also `2026-12-31T23:59:59Z#A-1001` if the order number is appended. `between` includes both ends, but no real timestamp is the bare string `2027-01-01`.

The partition key must be given as an equality. The sort key condition is optional and takes `=`, `<`, `<=`, `>`, `>=`, `between` or `begins_with`. No other attribute can appear in a key condition.

When a scenario describes a frequent lookup that needs a `Scan`, the design is missing a key or an index.

## Filter expressions

A filter expression removes items from the result **after** they are read and before they are returned. Two things follow. A `Query` or `Scan` consumes capacity for everything it reads before the filter, so filtering does not reduce the cost. Also, the page size limits are applied before it, so a page can contain far fewer items than you expected, or none.

In a `Query`, the filter cannot mention the partition or sort key: conditions on keys belong in the key condition. In a `Scan`, the filter can use any attribute.

The response counts both stages: `ScannedCount` is the number of items evaluated, and `Count` the number that survived the filter. A large `ScannedCount` with a small `Count` is the signature of an inefficient request.

A **projection expression** is different: it picks which attributes come back. It reduces the data returned, not the capacity consumed. Attribute names that collide with reserved words need a placeholder such as `#v`, supplied in `ExpressionAttributeNames`, in filters and projections as in any other expression.

## Pagination

One `Query` or `Scan` call reads at most **1 MB**, before any filter. If it stopped early, the response contains `LastEvaluatedKey`. Pass it as `ExclusiveStartKey` in the next call with the same parameters, and repeat until the response has no `LastEvaluatedKey`.

```python
def all_items(table, **params):
    while True:
        page = table.query(**params)
        yield from page["Items"]
        if "LastEvaluatedKey" not in page:
            return
        params["ExclusiveStartKey"] = page["LastEvaluatedKey"]
```

The end condition matters. An **empty page is not the end**: with a filter, DynamoDB can read a full page, discard all of it, and return zero items plus a `LastEvaluatedKey`. Code that stops on an empty list silently loses data. In the other direction, a `LastEvaluatedKey` does not promise that more matching items exist, only that the call stopped at a boundary.

`Limit` sets the maximum number of items **evaluated** per page, not the number of matches returned. Asking for `Limit=10` with a filter does not mean "ten matching items". The AWS CLI paginates for you by default.

## Reducing the damage of a Scan

Sometimes you really do need everything, for an export or a background sweep. A large scan is a sudden spike of consumption, often concentrated on one partition at a time, and it can throttle unrelated requests.

- A **smaller page size** (`Limit`) spreads the reads out and leaves gaps for other requests.
- Run the scan against a **separate copy** of the data rather than the table serving critical traffic.
- Retry throttled requests with **exponential backoff**.
- A **parallel scan** splits the work: each worker sends the same `TotalSegments` and its own `Segment`, numbered from 0, and paginates its own segment.

A parallel scan is **faster, not cheaper**, and uses capacity more aggressively. It fits when the table is at least 20 GB, provisioned read throughput is not fully used, and a sequential scan is too slow. Segments are assigned by hashing the partition key, so a skewed key gives uneven segments.

A scan is eventually consistent unless you set `ConsistentRead`, which doubles its read cost.

## Secondary indexes

A secondary index gives the same data another key to query by. DynamoDB maintains it for you; you never write to it directly. You read it with `Query` or `Scan`, naming the table and the index. `GetItem` does not work on an index, and key values in an index do **not** have to be unique.

| | Local (LSI) | Global (GSI) |
| --- | --- | --- |
| Partition key | Same as the table | String, Number or Binary |
| Sort key | Required | Optional |
| When created | Only with the table | Any time |
| Strong reads | Yes | No |
| Capacity | The table's | Its own |
| Per table | 5 | 20 by default |
| Size limit | 10 GB per partition key value | None |

A **local** secondary index is an alternative sort order within one partition key: the same customer's orders sorted by amount instead of date. You cannot add or delete one after the table exists, and having one imposes the 10 GB limit on each item collection, counting the table items and the index entries together.

Index key attributes must be top-level attributes of type String, Number or Binary.

A **global** secondary index re-keys the whole table: find orders by `ProductId`, across all customers. It is stored separately, scales separately, and is updated **asynchronously**. Usually the delay is a fraction of a second, but it can be longer, and the application must tolerate reading old data from it.

## Projections

Each index copies some attributes from the table:

- `KEYS_ONLY`: the table and index keys. Smallest and cheapest to maintain.
- `INCLUDE`: the keys plus the attributes you list.
- `ALL`: everything. Largest, since the item data is stored twice.

The choice has a sharp difference between the two index types. A query on a **GSI can return only projected attributes**; it never goes back to the table. A query on an **LSI can ask for any attribute**, and DynamoDB fetches the missing ones from the table, adding latency and read capacity for each whole item fetched.

Project what the frequent queries need. If an index serves rare queries on a write-heavy table, `KEYS_ONLY` keeps the write cost low.

## Sparse indexes and write costs

An item appears in an index only if it has the index's key attributes. Set `FlaggedForReview` on the few orders that need attention, index on it, and the index holds only those. This is a cheap way to find a small subset without scanning.

Writes to the table cost extra for each affected index. For a GSI the cost is charged to the **index's** capacity:

- Adding an item to an index, or removing one: one index write.
- Changing an indexed key value: **two**, a delete and a put.
- Changing only a projected attribute: one.
- Changing attributes that are neither keys nor projected: none.

Those counts assume entries of up to 1 KB. A larger index entry takes more write units, so a narrow projection also keeps writes cheap. A local secondary index adds write cost in a similar way, but it consumes the **table's** write capacity.

If a GSI cannot keep up with those writes, DynamoDB throttles **writes to the table**. That is back-pressure, covered in the last lesson. On a provisioned table, AWS advises giving a GSI write capacity at least equal to the table's.

## Limiting a caller to their own items

IAM policies can restrict access below the table level. The condition key `dynamodb:LeadingKeys` stands for the partition key value of the request, so a policy can allow a signed-in user to reach only items whose partition key equals their user ID:

```json
"Condition": {
  "ForAllValues:StringEquals": {
    "dynamodb:LeadingKeys": ["${www.amazon.com:user_id}"]
  }
}
```

The key must be used with `ForAllValues`. Do not allow `Scan` in the same statement: a scan is not tied to one partition key and returns everyone's items. The `dynamodb:Attributes` key similarly limits which attributes a request may name.

## How the exam asks

- *"Query by an attribute that is not the key, on an existing table."* A GSI. An LSI cannot be added later.
- *"Same partition key, another sort order, strongly consistent."* An LSI, chosen at table creation.
- *"The query on the index does not return an attribute."* It is not projected into the GSI.
- *"A large Query or Scan is missing results."* Pagination not followed to the end. Other causes of missing items are a GSI that has not caught up, an eventually consistent read, a sparse index (the item lacks the index key) and a filter.
- *"A scan is slow or expensive."* Model a key or index for the access pattern.

The traps:

- Treating a filter as a way to read less.
- Expecting strong consistency from a GSI.
- Using a parallel scan to lower cost.
- Stopping pagination on an empty page.
- Allowing `Scan` to a role that should see only its own items.

## Recap

- `Query` needs one partition key value; `Scan` reads everything.
- Filters and projections do not reduce capacity; loop on `LastEvaluatedKey`.
- LSI: same partition key, created with the table, strong reads allowed, shares capacity.
- GSI: its own key, added any time, eventual only, its own capacity, projected attributes only.
- Indexes add write cost, and an undersized GSI throttles the table.
- `dynamodb:LeadingKeys` limits a policy to items with a given partition key value.

## Sources

- [Querying tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.html)
- [Filter expressions for Query](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.FilterExpression.html)
- [Paginating query results](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.Pagination.html)
- [Scanning tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html)
- [Best practices for querying and scanning](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-query-scan.html)
- [Using secondary indexes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/SecondaryIndexes.html)
- [Using global secondary indexes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GSI.html)
- [Local secondary indexes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/LSI.html)
- [Key condition expressions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.KeyConditionExpressions.html)
- [IAM policy conditions for fine-grained access control](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/specifying-conditions.html)
- [Using projection expressions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ProjectionExpressions.html)
