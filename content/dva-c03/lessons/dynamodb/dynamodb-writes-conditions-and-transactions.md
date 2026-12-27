## The write operations

`PutItem`, `UpdateItem` and `DeleteItem` each act on one item, identified by its full primary key, and each is atomic. Their defaults surprise people:

- `PutItem` **replaces** an existing item with the same key, entirely.
- `UpdateItem` changes only the attributes you name, and **creates** the item if it does not exist.
- `DeleteItem` removes the item.

All three are unconditional by default: the last writer wins, and nobody is told that something was overwritten.

An update expression says what to change: `SET` adds or overwrites attributes and does arithmetic, `REMOVE` deletes attributes, `ADD` increases a number or adds to a set, and `DELETE` takes elements out of a set. All the actions in one expression are computed from the item **as it was before the update**, not one after another.

`ReturnValues` can hand back old or new values (for example `ALL_OLD` or `UPDATED_NEW`), which saves a separate read.

`BatchWriteItem` sends up to 25 puts and deletes (no updates) in one request, and `BatchGetItem` reads up to 100 items. Batches are **not** transactions: some requests in a batch can fail while others succeed, the call as a whole does not fail for that. The ones that did not go through come back as `UnprocessedItems` (writes) or `UnprocessedKeys` (reads), most likely because of throttling. Send them again with **exponential backoff**, waiting longer each time; an immediate retry can be throttled again. Some higher-level clients do this for you, such as the boto3 `batch_writer`.

The AWS SDKs retry requests automatically with exponential backoff, throttled ones included, and you can configure how many times. Retrying does not fix a request that is wrong: a failed condition or a validation error is for your code to handle.

## Items larger than 400 KB

A write that exceeds the item limit fails with `ValidationException`. There are three ways around the limit:

- **Compress** large attributes and store them as Binary. You can no longer filter on their content.
- **Split** the data into several items with the same partition key and different sort keys.
- **Store the object in Amazon S3** and keep its identifier in the item. No transaction spans DynamoDB and S3, so your code must handle partial failures, such as orphaned objects.

## Condition expressions

A condition expression makes a write happen only if the existing item satisfies it. DynamoDB checks it against the latest version of the item as part of the write itself. If the condition is false, the write fails with `ConditionalCheckFailedException`.

**Do not overwrite.** `attribute_not_exists` on a key attribute is true only when no item with that key exists:

```python
table.put_item(
    Item={"OrderId": "A-1001", "total": 42},
    ConditionExpression="attribute_not_exists(OrderId)",
)
```

With a composite key, the condition still looks only at the one item identified by both key values. It does not check whether the partition key is used by some other item.

**Enforce a rule.** Sell only what is in stock:

```python
table.update_item(
    Key={"ProductId": "bananas"},
    UpdateExpression="SET QuantityLeft = QuantityLeft - :n",
    ConditionExpression="QuantityLeft >= :n",
    ExpressionAttributeValues={":n": 3},
)
```

Two concurrent buyers cannot both take the last three units, because each condition is evaluated against the item as it is at the moment of that write. No read is needed first. Reading the quantity, checking it in code and then writing would leave a gap in which someone else could buy.

Other useful functions are `attribute_exists`, `attribute_type`, `begins_with`, `contains` and `size`. By default the exception does not include the item; set `ReturnValuesOnConditionCheckFailure` to `ALL_OLD` to see what made it fail without a second request.

## Counters and retries

An **atomic counter** is an unconditional increment, such as `SET ViewCount = ViewCount + :one`. Concurrent increments do not interfere. It is **not idempotent**: if a response is lost and you send the request again, you may count twice. That is acceptable for page views and not for money.

A conditional write can be safe to repeat when the condition checks the value being changed. "Set the price to 23 if it is 20" can be resent after a network error: if the first attempt succeeded, the second fails the condition and changes nothing. "Subtract 3 if there are at least 3" is **not** of this kind, because it can be true twice.

## Optimistic locking

Some changes cannot be written as one expression: the application reads an item, computes something, and writes the result. **Optimistic locking** detects that someone else wrote in between. Each item carries a version number; every write checks the version it read and increments it.

```python
from botocore.exceptions import ClientError

def add_tag(product_id, tag, attempts=3):
    for _ in range(attempts):
        item = table.get_item(Key={"ProductId": product_id},
                              ConsistentRead=True)["Item"]
        tags = sorted(set(item.get("ProductTags", [])) | {tag})
        try:
            table.update_item(
                Key={"ProductId": product_id},
                UpdateExpression="SET ProductTags = :tags, #v = :next",
                ConditionExpression="#v = :read",
                ExpressionAttributeNames={"#v": "Version"},
                ExpressionAttributeValues={
                    ":tags": tags,
                    ":read": item["Version"],
                    ":next": item["Version"] + 1,
                },
            )
            return
        except ClientError as error:
            if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
    raise RuntimeError("too much contention")
```

The sketch assumes the item exists with a `Version` attribute. The important part is that a retry **reads again** and recomputes. Resending the old values with a newer version number would overwrite the other writer, which is what the lock exists to prevent. Limit the attempts, since each one costs a read and a write.

The lock only protects against writers who follow the convention: a write that neither checks nor increments the version goes through unnoticed.

This loop is safe to repeat because adding the same tag twice has no extra effect. For a change such as "subtract 3", a write whose response was lost would be applied again after the fresh read. There you must record that the request was processed, as in the transaction below.

It is called optimistic because it takes no lock and assumes conflicts are rare. Under heavy contention on one item, retries pile up and cost write capacity. The AWS SDK for Java 2.x Enhanced Client can manage the version for you with `@DynamoDbVersionAttribute`.

## Transactions

`TransactWriteItems` groups up to **100 actions** on distinct items, in one or more tables, into an all-or-nothing operation. The actions are `Put`, `Update`, `Delete` and `ConditionCheck` (verify an item without changing it). If any condition fails, nothing is written. The request is limited to 4 MB, all tables must be in one account and Region, and two actions cannot target the same item. `TransactGetItems` reads up to 100 items as one consistent view.

This sketch takes stock at most once per request ID, however often the caller retries. `Requests` is a second table whose partition key is `RequestId`:

```python
import boto3

client = boto3.client("dynamodb")

def reserve(request_id, product_id, quantity):
    try:
        client.transact_write_items(
            ClientRequestToken=request_id,
            TransactItems=[
                {"Put": {
                    "TableName": "Requests",
                    "Item": {"RequestId": {"S": request_id}},
                    "ConditionExpression": "attribute_not_exists(RequestId)",
                }},
                {"Update": {
                    "TableName": "Products",
                    "Key": {"ProductId": {"S": product_id}},
                    "UpdateExpression": "SET QuantityLeft = QuantityLeft - :n",
                    "ConditionExpression": "QuantityLeft >= :n",
                    "ExpressionAttributeValues": {":n": {"N": str(quantity)}},
                }},
            ],
        )
        return "reserved"
    except client.exceptions.TransactionCanceledException as error:
        reasons = [r["Code"] for r in error.response["CancellationReasons"]]
        if reasons[0] == "ConditionalCheckFailed":
            return "reserved"  # an earlier attempt already did it
        if reasons[1] == "ConditionalCheckFailed":
            return "out of stock"
        raise  # a conflict, throttling or another cause: not decided here
```

Two protections work together. The **client request token** makes an identical repeat return success without writing again, but only for **10 minutes**; reusing it with different parameters inside that window raises `IdempotentParameterMismatch`. The marker item covers repeats after that. The cancellation reasons are listed in the order of the actions, so the code can tell which condition failed. The request ID must come from the caller and stay the same across retries.

## Conflicts, isolation and cost

A transaction that collides with another one on the same item is canceled with `TransactionCanceledException`, and the SDKs do not retry it for you. A plain write that collides with an ongoing transaction fails with `TransactionConflictException`.

Transactions are serializable against single-item reads and writes. A `Query`, `Scan` or batch read is only read-committed with respect to a transaction: it can see some of its items new and others old. Use `TransactGetItems` for a consistent snapshot. The guarantees hold only in the Region where the write was made, not across global table replicas, and transactions cannot act on indexes.

DynamoDB performs two underlying operations per item, to prepare and to commit, so a transaction costs **double** the capacity, even when it is canceled. Do not group writes that do not need to succeed together, and do not use transactions for bulk loading.

## How the exam asks

- *"Do not overwrite an existing item."* `PutItem` with `attribute_not_exists`.
- *"Two users update the same item and one change is lost."* Optimistic locking with a version number.
- *"Several items must change together or not at all."* `TransactWriteItems`.
- *"A retried request must not apply twice."* A condition that a repeat would fail, or, for `TransactWriteItems` only, a client request token, which lasts 10 minutes.

The traps:

- Choosing `BatchWriteItem` when all writes must succeed together.
- Solving a lost update with a strongly consistent read. It gives the latest value and protects nothing after that.
- Using an atomic counter where the count must be exact.
- Retrying a version conflict without reading again.

## Recap

- `PutItem` replaces; `UpdateItem` creates the item if missing.
- A condition is checked as part of the write; failure raises `ConditionalCheckFailedException` and still costs write capacity.
- Optimistic locking: compare the version read, increment it, on conflict read again.
- Transactions: up to 100 items and 4 MB, all or nothing, double cost, token valid 10 minutes.
- Batches are not atomic; retry unprocessed entries with backoff.
- Over 400 KB: compress, split into items, or keep the object in S3.

## Sources

- [Working with items and attributes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html)
- [Using update expressions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.UpdateExpressions.html)
- [Condition expression examples](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html)
- [Optimistic locking with version number](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html)
- [Transactions: how it works](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
- [Error handling with DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html)
- [Storing large items and attributes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-use-s3-too.html)
- [Constraints in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
