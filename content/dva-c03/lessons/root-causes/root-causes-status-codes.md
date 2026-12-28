## Start with who is complaining

A failing request crosses several layers: the client, a front door such as API Gateway, a compute service such as Lambda, and whatever that code calls, such as a DynamoDB table. Each layer can reject the request itself, or pass on a failure from the layer behind it. The status code the client sees was chosen by **one** of them, and finding out which one is most of the diagnosis.

Ask two questions before changing anything:

1. **Did the target run at all?** A request that was rejected (bad input, no permission, throttled) needs a different fix from code that ran and failed.
2. **Whose fault is it?** As a rule, a `4xx` points at the request or at the caller's limits, and a `5xx` at the service side. The rule has exceptions, and the sections below give the ones that matter.

## Lambda: rejected or failed

Lambda separates the two cases sharply.

An **invocation error** means Lambda did not run your function. It validates the request and checks for scaling capacity first, so the causes are bad parameters or a malformed payload, missing permissions, function settings and limits. These come back with a `400` or `500` series status code.

A **function error** means the function ran, or tried to, and your code or the runtime failed. An uncaught exception and a timeout are both examples. Here a synchronous `Invoke` returns **status 200**, and the failure shows in the `X-Amz-Function-Error` header, with a JSON error object as the response body.

So a client that only checks the status code treats every crash as a success. With the SDK, check both:

```python
import json
import boto3

client = boto3.client("lambda")

def call(function_name, event):
    # Raises if Lambda refuses the invocation.
    response = client.invoke(FunctionName=function_name, Payload=json.dumps(event))
    body = json.loads(response["Payload"].read())
    if "FunctionError" in response:  # ran and failed, although the status is 200
        raise RuntimeError(f"{body.get('errorType')}: {body.get('errorMessage')}")
    return body
```

Where you look for the error depends on how the function was invoked. A direct synchronous caller gets it in the response. An asynchronous invocation or an event source mapping has no caller waiting, so you look in the function's logs, a dead-letter queue or a failed-event destination. Retry behavior also differs by invocation type, which the Lambda events and errors topic covers.

## API Gateway in front of Lambda

With a Lambda **proxy** integration on a REST API, API Gateway treats invocation errors and function errors as its own internal errors, and the status code tells you which side of the line you are on:

| What happened | Client sees (REST API) |
| --- | --- |
| Lambda rejected the invocation | `500` |
| The function ran and returned an error | `502` |
| The function returned the wrong response shape | `502` |

The body is the same unhelpful `{"message": "Internal server error"}`, and API Gateway does **not** retry the invocation.

A `502` therefore sends you to the function: read its logs for an exception or a timeout, then check that the response has the proxy format (a numeric `statusCode`, `headers` if any, and a `body` that is a **string**). A `500` sends you to whatever stops Lambda from accepting the call, such as permission or throttling. Rule out API Gateway itself too: an invalid API configuration and a failed or misconfigured authorizer also return `500`.

To return a useful error instead, catch it in the function and answer in the proxy format:

```javascript
export const handler = async (event) => {
  try {
    const order = await readOrder(event.pathParameters.id); // your own function
    if (!order) return reply(404, { message: "Order not found" });
    return reply(200, order);
  } catch (error) {
    console.error(JSON.stringify({ name: error.name, message: error.message }));
    return reply(500, { message: "Could not read the order" });
  }
};

const reply = (statusCode, body) => ({ statusCode, body: JSON.stringify(body) });
```

A **custom** (non-proxy) integration behaves differently: an unmapped function error reaches the client as `200 OK`. The API Gateway topic teaches how to map it.

### When the body says nothing

For an HTTP API, enable access logging and add the variable `$context.integrationErrorMessage` to the log format. The log line then states what went wrong with the integration, for example that API Gateway lacked permission to invoke the function, or that the function's response was not in the required format. If your logs show no message there, add `$context.error.message` and `$context.error.responseType` for more information.

For a REST API, **execution logging** records API Gateway's processing steps and errors, and **access logging** records who called and how.

## Reading an error from an AWS service

The same structure appears when your code calls an AWS API. A DynamoDB error has three parts: an **HTTP status code**, an **exception name** and a **message**. The exception name is the useful one to branch on, because very different problems share status `400`:

| Exception | Meaning | Retry as is? |
| --- | --- | --- |
| `ValidationException` | Bad or missing parameter | No |
| `ResourceNotFoundException` | No such table, or not ready yet | No |
| `ConditionalCheckFailedException` | Your condition was false | No |
| `ProvisionedThroughputExceededException` | Throttled | Yes, with backoff |

So "`4xx` means do not retry" is wrong for throttling. A `500` (`InternalServerError`) or `503` (`ServiceUnavailable`) is a problem on the service side, usually temporary, and can be retried. The AWS SDKs already retry with exponential backoff.

### A 500 on a write is ambiguous

After a `500` on a write, the write **may or may not have happened**. A blind retry of an increment can count twice. For a single-item write, read the item first, or make the write conditional so that repeating it is harmless:

```python
import boto3

orders = boto3.resource("dynamodb").Table("Orders")

def create_order(order_id, total):
    """order_id is chosen once by the caller and reused on every attempt."""
    try:
        orders.put_item(
            Item={"orderId": order_id, "total": total},
            ConditionExpression="attribute_not_exists(orderId)",
        )
    except orders.meta.client.exceptions.ConditionalCheckFailedException:
        pass  # an earlier attempt already stored this order
```

The condition is checked and the item written as one operation, so two concurrent attempts cannot both create it. Generating a new ID inside the function would defeat this, since each retry would look like a new order. When the whole operation must be idempotent, `TransactWriteItems` accepts a client request token, valid for 10 minutes after the request finishes, that identifies repeated attempts.

## Keep the request ID

Responses from AWS services carry a **request ID**. Log it, especially for slow or failed calls: AWS Support uses it to trace what happened on their side. If a service keeps returning `5xx` errors, check the AWS Health Dashboard before changing your code. For DynamoDB, the `SystemErrors` metric counts these errors, and a sustained high rate is the signal to investigate or open a case.

## Debugging the code itself

Some defects only show in the deployed environment. Two symptoms come up often:

- **A function fails on some inputs only.** Events can arrive with missing attributes, wrong types or values outside the expected range. Validate them, and test with the largest payloads you expect. One classic case: object keys in S3 event notifications are **URL-encoded**, so a file name with a space raises `NoSuchKey` until the code decodes it.
- **The wrong code seems to run.** A call without a version or alias runs `$LATEST`. The `START` line in the function's log shows the version that actually ran.

```javascript
const key = decodeURIComponent(event.Records[0].s3.object.key.replace(/\+/g, " "));
```

When logs are not enough, the AWS Toolkit for Visual Studio Code can debug a Lambda function remotely, in its real environment.

## How the exam asks

The scenario gives a symptom and asks for the cause or the next step. Read for the layer that produced the response.

- *"The Invoke call returns 200 but the work did not happen."* Look for `X-Amz-Function-Error` and the function's logs.
- *"A REST API with proxy integration returns 502."* The function failed or answered in the wrong shape.
- *"An HTTP API returns Internal Server Error and the reason is unknown."* Log `$context.integrationErrorMessage`.
- *"A write failed with a 500; how to retry safely?"* A condition, a read first, or a transaction with a client request token.

The traps:

- Treating status `200` from `Invoke` as success.
- Returning an object, not a string, as `body` from a proxy integration.
- Refusing to retry every `4xx`, including throttling, or retrying a `ValidationException` unchanged.
- Assuming API Gateway retries a failed Lambda invocation for you.

## Recap

- Decide first whether the target ran, and which layer chose the status code.
- Lambda: `4xx`/`5xx` for a rejected invocation, `200` plus `X-Amz-Function-Error` for a failed function.
- Proxy integration: `500` when Lambda rejects the call, `502` for a function error or a malformed response.
- DynamoDB: branch on the exception name; `5xx` and throttling can be retried, request errors cannot.
- A `500` on a write leaves the outcome unknown, so make retries idempotent.
- Log request IDs.

## Sources

- [Troubleshoot invocation issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-invocation.html)
- [Troubleshoot execution issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-execution.html)
- [Synchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html)
- [How Lambda handles errors and retries with asynchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)
- [Handling Lambda errors with an API Gateway API](https://docs.aws.amazon.com/lambda/latest/dg/services-apigateway-errors.html)
- [Lambda proxy integrations in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-lambda-proxy-integrations.html)
- [Handle Lambda errors in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/handle-errors-in-lambda-integration.html)
- [Troubleshooting HTTP API Lambda integrations](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-troubleshooting-lambda.html)
- [Execution logging for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/rest-api-execution-logging.html)
- [Access logging for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-access-logging.html)
- [Gateway response types for API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/supported-gateway-response-types.html)
- [Error handling with DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html)
- [How DynamoDB transactions work](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
- [Troubleshooting internal server errors in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TroubleshootingInternalServerErrors.html)
