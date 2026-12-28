## Why a request can happen twice

An operation is **idempotent** when making it several times has the same effect on the system as making it once. It matters because repeats are normal. An SDK retries after a timeout even though the first request may have succeeded. A queue can hand you the same message again. A workflow step can be retried after it did half its work.

The key point is that a lost response looks exactly like a lost request. If a call to create a payment times out, you do not know whether the payment exists. Retrying is the right thing to do only if the second attempt cannot create a second payment. That is why the retry-with-backoff pattern says operations should be idempotent: without that, partial or repeated updates can corrupt your data.

## Operations that are and are not safe

Some operations are naturally repeatable. Setting an order's status to `SHIPPED` twice leaves it `SHIPPED`. Deleting an item that is already gone changes nothing more. Others accumulate: adding 1 to a counter, appending to a list, sending an email or charging a card happen again on every attempt.

DynamoDB shows the difference well. After a `500` on a write, the write may or may not have happened. For a single-item `PutItem`, `UpdateItem` or `DeleteItem`, read the item before retrying, or use a condition expression so that a repeat cannot damage it. For `TransactWriteItems`, a **client request token** lets you resend the same request safely. The mechanics of conditional writes and transactions are taught in the DynamoDB topic.

## Idempotency keys

To make an accumulating operation safe, give each piece of business work an identifier, keep it the same on every attempt, and let the receiving side reject or ignore repeats. The important part is *where* the identifier is created.

```python
import uuid

# Wrong: every attempt looks like a new payment.
call_with_backoff(lambda: create_payment(str(uuid.uuid4()), amount), is_retryable)

# Better: one identifier for the business request, reused by each attempt.
payment_id = str(uuid.uuid4())
call_with_backoff(lambda: create_payment(payment_id, amount), is_retryable)
```

This sketch still has a gap: if the whole process is restarted, a new `payment_id` is generated. When repeats can come from outside, such as a redelivered message or a user pressing a button again, the identifier should arrive with the request or be derived from the business data, such as the order number.

The receiving side has to make its "have I seen this?" check and its write one atomic step. Reading first and writing afterwards lets two concurrent attempts both see nothing and both proceed. The Lambda functions topic walks through a claim pattern that handles this, including a crash halfway through.

## Idempotency that services give you

Several services can recognize repeats for you. Each has a scope and a limit, and knowing them is what separates a good answer from a plausible one.

| Mechanism | What it recognizes | Limit of the guarantee |
| --- | --- | --- |
| `TransactWriteItems` client token | The same write transaction | 10 minutes after the request finishes |
| SQS FIFO deduplication | A repeated send | 5-minute deduplication interval |
| Durable Lambda execution name | A repeated invocation request | While the execution name is retained |
| Standard workflow execution name | A second start of a running execution | Name cannot be reused until its history expires |

For the DynamoDB token, a repeat with the same token succeeds without writing again. Reusing it with different parameters inside the window raises `IdempotentParameterMismatch`, and after 10 minutes the same token counts as a new request.

SQS behaves differently by queue type. A **standard queue** delivers at least once, so on rare occasions you receive a message again, and your consumer must be idempotent. A **FIFO queue** does not introduce duplicates if you retry `SendMessage` within the interval, using either a deduplication ID you supply or content-based deduplication, which hashes the body but not the message attributes. It does not make your downstream side effects atomic.

For a **durable Lambda function**, the execution name works as an idempotency key: invoking again with the same name and payload returns the existing execution, and the same name with a different payload raises `DurableExecutionAlreadyStartedException`. The starts are protected, but the steps inside still run at least once, so a step that charges a card needs its own key. Event source mappings do not give you this: each invocation starts a new execution.

Workflow starts have their own rules. A Standard workflow does not start a second execution under the name of one that is running, and after that run completes, starting with the same name raises an error until the execution history expires. Express workflows do not manage this, so starting the same name twice runs it twice. The next lesson compares the two.

## Results that do not fit in one response

A list or query can match more than a service returns at once. The service sends one page and a **pagination token**. You send that token with the next request, and continue until a response has no token. The names vary: `NextToken`, `Marker`, `ContinuationToken`, and for DynamoDB a `LastEvaluatedKey` in the response that you pass back as `ExclusiveStartKey`. A token is only valid if it came from an earlier response of the same operation, and many operations also accept a maximum page size.

Ignoring the token is a quiet bug. There is no error, the code simply processes the first page and reports success. It often passes testing with a small dataset and fails in production.

Most SDKs provide **paginators** that handle the token for you:

```python
import boto3

client = boto3.client("dynamodb")
pages = client.get_paginator("query").paginate(
    TableName="Orders",
    KeyConditionExpression="CustomerId = :c",
    ExpressionAttributeValues={":c": {"S": "c-123"}},
)
for page in pages:
    for item in page["Items"]:
        handle(item)
```

Note that an empty page is not the end. In DynamoDB a filter is applied after the page limit, so a page can hold no matching items and still return a `LastEvaluatedKey`. The only reliable end signal is a missing token.

The AWS CLI paginates automatically. `--page-size` changes how many items each call asks for but still returns everything, `--max-items` limits what you get back and gives a token for the rest, and `--no-paginate` returns only the first page.

## Long jobs: pages and repeats together

If a job cannot finish all pages in one run, save the token and resume later.

```python
def process_some(client, request, start_key, save_key, time_is_short):
    params = dict(request)
    if start_key:
        params["ExclusiveStartKey"] = start_key
    while True:
        page = client.query(**params)
        for item in page["Items"]:
            handle(item)          # must be idempotent
        next_key = page.get("LastEvaluatedKey")
        save_key(next_key)        # only after the page; None means finished
        if next_key is None or time_is_short():
            return next_key
        params["ExclusiveStartKey"] = next_key
```

`save_key` stores the token somewhere durable after each page. If the process dies, the next run starts from the last stored token, so it repeats the unfinished page instead of skipping it. The sketch assumes one run of the job at a time. Saving only when the function returns would repeat every page of the interrupted run. That choice, repeat rather than lose, is only safe because `handle` is idempotent. Saving the token before handling the page would reverse it and silently drop items.

## How the exam asks

- *"Customers are sometimes charged twice after timeouts."* Make the operation idempotent with a stable key and an atomic check. More timeout or fewer retries only makes it rarer.
- *"Retry a DynamoDB transaction safely."* Send the same `ClientRequestToken`.
- *"The application shows only part of the results."* Follow the pagination token, or use a paginator.

Traps:

- Generating a new ID on each attempt.
- Using the message ID when the same order can arrive in two messages.
- Checking for a duplicate and writing in two separate steps.
- Believing a FIFO queue or a workflow name makes every side effect happen once.
- Treating an empty page, or one smaller than the limit, as the last one.

## Recap

- A lost response is indistinguishable from a lost request, so repeats must be harmless.
- Create the idempotency key once per business request and keep it across attempts.
- Built-in deduplication has a window and a scope; your consumer still needs care.
- Follow the token until there is none; paginators do it for you.
- When resuming, record progress after the work, not before.

## Sources

- [Retry with backoff pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/retry-backoff.html)
- [Error handling with DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html)
- [Amazon DynamoDB Transactions: How it works](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
- [Amazon SQS at-least-once delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
- [Exactly-once processing in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html)
- [Lambda durable functions: Idempotency](https://docs.aws.amazon.com/lambda/latest/dg/durable-execution-idempotency.html)
- [Choosing workflow type in Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)
- [Pagination](https://docs.aws.amazon.com/sdkref/latest/guide/feature-pagination.html)
- [Paginating table query results in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.Pagination.html)
