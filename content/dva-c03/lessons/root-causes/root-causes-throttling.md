## What throttling tells you

A throttled request hit a limit on rate or concurrency. The request itself is fine and can succeed later. Find **which limit**, on **which resource**: waiting helps a short spike and does nothing for sustained demand.

The status code is not always `429`. API Gateway and Lambda use `429`, but DynamoDB reports throttling as a `400` error with a specific exception name. Code that looks only for `429` misses it.

## API Gateway

API Gateway throttles with a **token bucket**: the rate is how fast tokens are added, the burst is the size of the bucket, and each request takes one. When requests exceed both, clients may receive `429 Too Many Requests`. The limits are applied on a best-effort basis, so treat them as targets and not as exact ceilings.

Several limits can be the one you hit. For a REST API, API Gateway applies them in this order:

1. Per-client or per-method limits set in a **usage plan**.
2. Per-method limits set on the **stage**.
3. The **account-level** limit for the Region, shared by all your APIs there.
4. AWS's own Regional limit, which you cannot change.

The third explains a common surprise: a quiet API returns `429` because **another** API in the same account and Region is using the shared limit. HTTP APIs have that account limit too, plus stage and route limits. AWS Support can raise the account limit. The API Gateway topic teaches the configuration.

On a REST API, two gateway responses both use `429`:

| Response type | Cause | What helps |
| --- | --- | --- |
| `THROTTLED` | A rate or burst limit | Slower sending, a higher limit |
| `QUOTA_EXCEEDED` | A usage plan's quota is used up | A larger quota, or waiting for the next period |

Backoff of a few seconds is pointless against a used-up monthly quota.

## Lambda

Lambda throttles with status `429` when it cannot take another invocation. The causes (account concurrency, the function's reserved concurrency, the request rate and the scaling rate) are taught in the Lambda functions topic. For troubleshooting, three patterns matter.

**One function starves the others.** Functions in a Region share the account's concurrency, so a busy one can get unrelated functions throttled. Reserved concurrency guarantees a function its share and also caps it.

**The caller decides what a throttle looks like.** A synchronous caller receives the error and must retry. For an asynchronous invocation, the sender sees no error: Lambda keeps the event in its queue and retries with growing intervals, for up to 6 hours by default, and then **discards** it. So the symptom is delay, then loss, unless you configure an on-failure destination or a dead-letter queue. Behind API Gateway, a rejected invocation reaches the client as `500`, so a `500` under load can be Lambda throttling in disguise.

**Stopping on purpose.** Setting reserved concurrency to zero throttles every invocation. It is the quick way to halt a function that is calling itself in a loop while you find the cause, and it is also the first thing to check when a function suddenly throttles everything.

### Queues: throttling, errors or backlog

When a Lambda function reads an SQS queue and the queue keeps growing, three different problems look alike from the queue's side: the age of the oldest message and the number of visible messages both rise. The function's metrics separate them.

| Function metrics | Diagnosis |
| --- | --- |
| Throttles above zero, no errors | Concurrency limit reached |
| Errors rising, concurrency falling | Failing code; Lambda scales down |
| No errors or throttles, queue still grows | Possibly producers outpacing consumers |

For the first case, find which limit applies. If the function has reserved concurrency, raise that; a larger account quota does nothing for it. Keep reserved concurrency at or above the total **maximum concurrency** of its queue mappings. Otherwise raise the account quota. Faster invocations and larger batches help either way. Set the queue's visibility timeout to at least six times the function timeout, which leaves room to retry throttled batches.

For the second, **adding concurrency does not help**: Lambda deliberately stops scaling up a mapping whose function fails, so fix the error shown in the function's logs.

Before settling on the third, rule out two things. A maximum concurrency setting on the mapping caps consumption. And with partial batch responses (`ReportBatchItemFailures`), a function can return normally while listing failed messages in `batchItemFailures`; Lambda applies no backoff, so check whether the same messages keep coming back. If neither applies, raise throughput: a larger batch, more concurrency or provisioned mode.

## DynamoDB

DynamoDB tells you more than most services. A throttling exception (`ProvisionedThroughputExceededException`, `ThrottlingException` or `RequestLimitExceeded`) carries a list of **throttling reasons**, each with two fields: a reason and the ARN of the affected table or index.

The reason is built as resource, operation and limit:

```
TableWriteKeyRangeThroughputExceeded
│    │    └ limit: one partition's throughput
│    └ operation: write
└ resource: table (or Index)
```

| Limit in the reason | What ran out |
| --- | --- |
| `KeyRangeThroughputExceeded` | A single partition's throughput |
| `ProvisionedThroughputExceeded` | Provisioned capacity |
| `AccountLimitExceeded` | Account-level quota (on-demand) |
| `MaxOnDemandThroughputExceeded` | A maximum you configured |

Read the reason before acting. `KeyRangeThroughputExceeded` means a hot partition: raising the table's capacity leaves the busy key just as busy. And if the ARN names an **index** while the request wrote to the table, the index is holding the table back. The DynamoDB topic teaches the fixes, including write sharding and index back-pressure.

### Confirm it in CloudWatch

Each reason has a matching metric, for example `WriteKeyRangeThroughputThrottleEvents` for the case above. Watch it over time to see when throttling happens.

Be careful with the general `ThrottledRequests` metric. It goes up **by one per request** that had anything throttled, so a single write that was throttled on the table and on two indexes counts once. The event metrics, `ReadThrottleEvents`, `WriteThrottleEvents` and the per-cause ones, show the real extent.

For partition problems, **CloudWatch Contributor Insights** for DynamoDB shows which keys are most accessed and most throttled. If no key stands out, the cause can be sequential access across a range, such as a long `Scan` or writing items back in the order a scan returned them.

## Retrying without making it worse

The AWS SDKs retry throttled requests with exponential backoff. If you retry yourself, wait longer after each failure, add random jitter when many clients compete, and stop after a bounded number of attempts.

Batch operations hide a special case. `BatchWriteItem` can **succeed** while some writes were not done: they come back in `UnprocessedItems` (`UnprocessedKeys` for `BatchGetItem`). No exception tells you, so code that ignores the field silently loses data.

```python
import random
import time
from botocore.exceptions import ClientError

THROTTLED = {"ProvisionedThroughputExceededException",
             "RequestLimitExceeded", "ThrottlingException"}

class UnprocessedWrites(Exception):
    def __init__(self, write_requests):
        super().__init__(f"{len(write_requests)} writes were not processed")
        self.write_requests = write_requests

def write_batch(client, table_name, write_requests, max_attempts=8):
    """write_requests: up to 25 PutRequest or DeleteRequest entries."""
    pending = write_requests
    for attempt in range(max_attempts):
        try:
            response = client.batch_write_item(RequestItems={table_name: pending})
            pending = response.get("UnprocessedItems", {}).get(table_name, [])
        except ClientError as error:  # raised when nothing could be written
            if error.response["Error"]["Code"] not in THROTTLED:
                raise
        if not pending:
            return
        time.sleep(random.uniform(0, min(5, 0.05 * 2**attempt)))
    raise UnprocessedWrites(pending)
```

When every remaining write is throttled, the call raises instead of returning them, so the loop catches that and keeps `pending`. The final error carries the unwritten requests so the caller can store them.
## How the exam asks

The stem describes errors under load and asks for the cause, or for the fix with the least work.

- *"Writes are throttled although the table's consumed capacity is well below what is provisioned."* A hot partition or an index; read the throttling reason and ARN.
- *"A new batch job causes an unrelated function to be throttled."* Shared concurrency; give one of them reserved concurrency.
- *"Some items from a batch write are missing and no error was raised."* Retry `UnprocessedItems` with backoff.
- *"Partners get 429 at the end of each month."* A usage plan quota, not a rate limit.

The traps:

- Increasing table capacity for a `KeyRange` reason.
- Trusting `ThrottledRequests` as a count of throttled operations.
- Raising concurrency for a queue consumer that is failing, not throttled.
- Retrying immediately, without backoff.

## Recap

- Find the limit and the resource before choosing a fix.
- API Gateway `429`: usage plan, stage or method, account and Region; a quota is different from a rate.
- Lambda throttles are shared-pool problems as often as function problems.
- Queue growing: throttles, errors and backlog have different fixes.
- DynamoDB reasons read as resource, operation, limit.
- Check `UnprocessedItems` and back off.

## Sources

- [Throttle requests to your REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html)
- [Throttle requests to your HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-throttling.html)
- [Gateway response types for API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/supported-gateway-response-types.html)
- [Troubleshoot invocation issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-invocation.html)
- [Troubleshoot event source mapping issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-event-source-mapping.html)
- [How Lambda handles errors and retries with asynchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)
- [Creating and configuring an Amazon SQS event source mapping](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html)
- [Scaling behavior for Amazon SQS event source mappings](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html)
- [Handling errors for an SQS event source](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html)
- [Handling Lambda errors with an API Gateway API](https://docs.aws.amazon.com/lambda/latest/dg/services-apigateway-errors.html)
- [Configuring reserved concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html)
- [Diagnosing throttling in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/throttling-diagnosing-workflow.html)
- [CloudWatch throttling metrics](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TroubleshootingThrottling-cloudwatch.html)
- [Error handling with DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html)