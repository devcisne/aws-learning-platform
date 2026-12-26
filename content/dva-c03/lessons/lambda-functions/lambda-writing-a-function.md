## The handler, the event and the context

A Lambda function is a handler plus whatever your code does around it. You tell Lambda where the entry point is by naming the **handler** in the function configuration (in a SAM template, for example, `Handler: index.handler`). The runtime calls it with two things:

- the **event**: the data for this invocation, formatted by the runtime so your code can use it (the S3 object that was uploaded, the HTTP request that arrived, and so on);
- the **context**: information about the invocation and the function, such as the function name and the request ID.

When the handler finishes with one event, the runtime sends it the next. Two behaviors around that loop matter:

- If your code throws an error, the runtime returns the error to whoever invoked the function. What the invoker then does (retry, discard, send elsewhere) depends on how it invoked, and that is the subject of the later topic "Lambda events and errors".
- The runtime captures what your function prints and sends it to CloudWatch Logs. It also writes entries when an invocation starts and ends, plus a report line with the request ID, billed duration and initialization duration. Logging has its own quotas, so log data can be lost when it is throttled or, in some cases, when an instance is stopped.

A minimal Python function, and the same in Node.js (ES module):

```python
def lambda_handler(event, context):
    name = event.get("name", "world")
    return {"message": f"hello {name}"}
```

```javascript
export const handler = async (event) => {
  const name = event.name ?? "world";
  return { message: `hello ${name}` };
};
```

## Work that belongs outside the handler

Lambda creates an execution environment, runs your static code once, and then runs the handler for each event the environment receives (see the first lesson). That gives a simple rule for where code goes:

- **Outside the handler (initialization):** things that are expensive to build and the same every time: SDK clients, database connections, loaded configuration. Once initialized, an instance of your function can process thousands of requests, so this cost is paid rarely.
- **Inside the handler:** everything that belongs to one event.

```python
import os
import boto3

# Initialization: once per execution environment
bucket_name = os.environ["BUCKET_NAME"]
s3 = boto3.client("s3")

def lambda_handler(event, context):
    # Per event: the key comes from this request only
    head = s3.head_object(Bucket=bucket_name, Key=event["key"])
    return {"size": head["ContentLength"]}
```

Putting `boto3.client(...)` inside the handler would work, and would repeat the setup on every event.

Details the documentation calls out:

- **Lazy loading for rare paths.** If large objects are needed by only some execution paths, do not build them during Init. Create them the first time that path runs, inside the handler, and keep them in a variable at module level so later invocations in the same environment reuse them. A cold start then does not pay for them. With provisioned concurrency the balance shifts: Lambda runs your initialization code when it allocates the environments, so work done outside the handler costs no latency during invocations.
- **Keep-alive for persistent connections.** Lambda purges idle connections over time. If you reuse a connection that has gone idle, the call fails with a connection error. Use the keep-alive directive of your runtime or SDK.
- **No per-invocation data in globals.** A global variable that holds data for one invocation and is reset for the next should be a local variable inside the handler. This prevents leaks across invocations and also helps initialization performance.
- **Do not keep user data or other sensitive information in the environment.** Environments are reused. If you need mutable state that cannot live in memory inside the handler, consider a separate function, or separate versions of one function, for each user.

## Idempotency

An operation is **idempotent** if running it twice with the same input has the same effect as running it once. Lambda guidance is to write idempotent code, validate events, and handle duplicates gracefully.

The reason is that you cannot assume each event reaches your code once. Event source mappings process each event *at least once*, so duplicates can occur. With SQS, the messages in a batch are hidden for the queue's visibility timeout, and if the function fails the batch becomes visible again after it expires. A mismatch between function and queue adds duplicates: the function's expected invocation time should not exceed the visibility timeout, and updating a function's configuration so that it does can produce duplicate invocations. So a longer visibility timeout helps, but it does not replace idempotency: at-least-once delivery remains. Do both. (Retries and event sources are covered in "Lambda events and errors".)

The check "was this order already handled?" followed by "handle it" is **not** idempotent on its own. Two concurrent invocations can both pass the check, and a crash between the charge and the record makes the retry charge again. The pattern that holds up is an atomic claim on a business key, plus an idempotency key for the side effect. This sketch uses a DynamoDB conditional write; the mechanism is general DynamoDB practice, not something the cited AWS Lambda pages describe:

```python
import os
import time
import boto3
from botocore.exceptions import ClientError

table = boto3.resource("dynamodb").Table(os.environ["IDEMPOTENCY_TABLE"])
LOCK_SECONDS = 60

def claim(order_id):
    now = int(time.time())
    try:
        table.put_item(
            Item={"orderId": order_id, "status": "IN_PROGRESS", "lockExpires": now + LOCK_SECONDS},
            # Succeeds only if nobody holds the order, or an earlier attempt's lock has expired.
            ConditionExpression="attribute_not_exists(orderId) OR (#s = :progress AND lockExpires < :now)",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":progress": "IN_PROGRESS", ":now": now},
        )
        return True
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        return False

def lambda_handler(event, context):
    order_id = event["orderId"]
    if not claim(order_id):
        if table.get_item(Key={"orderId": order_id}, ConsistentRead=True)["Item"]["status"] == "DONE":
            return {"status": "already-charged"}
        raise RuntimeError("order is being processed; retry later")

    charge_customer(order_id, idempotency_key=order_id)   # the payment provider ignores a repeated key
    table.update_item(
        Key={"orderId": order_id},
        UpdateExpression="SET #s = :done",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":done": "DONE"},
    )
    return {"status": "charged"}
```

The conditional write makes the claim atomic. If the function crashes after charging, the lock expires, the retry claims the order again, and the repeated idempotency key stops the second charge. Key on the order, not on the message or event ID: the same order can arrive in two different messages. The Powertools for AWS Lambda libraries include a ready-made idempotency utility for Python, TypeScript, Java and .NET.

## Best practices

The best-practices page is a list of small rules. The ones that matter in scenarios:

- **Use environment variables for operational parameters.** Do not hard-code the bucket name.
- **Avoid recursive invocations.** A function that invokes itself, or starts a process that triggers it again, can multiply invocations and cost. If you see an unintended volume of invocations, set reserved concurrency to `0` straight away. That throttles every invocation while you fix the code.
- **Do not depend on undocumented or non-public APIs.** Lambda updates its internal APIs for managed runtimes, and the updates may not be backward compatible.
- **Grant the execution role only what the function needs.**
- **Know the quotas.** Payload size, file descriptors and `/tmp` space are the limits that are easy to overlook (see the configuration lesson).
- **Test to choose memory and timeout.** Memory also sets CPU, and load testing shows how long the function really runs and whether dependencies cope with Lambda's scaling.
- **Prefer CloudWatch metrics and alarms to code that publishes metrics itself.** For custom metrics, the embedded metric format (EMF) emits them through your logs instead of synchronous CloudWatch calls from the function.
- **Use structured JSON logging.**
- **Delete functions you no longer use.** Every function and function version consumes code storage.
- **Build in throttle tolerance for synchronous callers:** timeouts, retries with backoff and jitter, and provisioned concurrency.

## The exam angle, and the traps

- *Customers are charged twice, or an item is written twice.* The answer changes the code: make it idempotent. A bigger visibility timeout, more memory or another batch size alone does not remove at-least-once delivery.
- *A client or connection is built in the handler.* Move it to initialization. Moving everything there is its own trap for objects that only rare paths use.
- *A value differs per environment.* Environment variable.
- *Runaway invocations from a recursive trigger.* Reserved concurrency `0` now, fix the code after.
- *One user sees another user's data.* A global holds request data; use a local variable.
- *A call on a reused connection fails.* Use keep-alive.
- *Custom metrics from the handler.* EMF, not a synchronous CloudWatch call.

## Recap

- The handler is named in the configuration and receives the event and context. Errors go back to the invoker.
- Clients and connections outside the handler, per-event data inside, keep-alive on connections.
- Delivery can repeat, so make the work idempotent with an atomic claim on a business key, and keep the queue's visibility timeout above the function's run time.
- Reserved concurrency `0` stops a runaway function.

## Sources

- [Lambda programming model](https://docs.aws.amazon.com/lambda/latest/dg/foundation-progmodel.html)
- [Understanding the Lambda execution environment lifecycle](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
- [Using Lambda with Amazon SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html)
- [Configuring provisioned concurrency](https://docs.aws.amazon.com/lambda/latest/dg/provisioned-concurrency.html)
- [Configuring reserved concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
