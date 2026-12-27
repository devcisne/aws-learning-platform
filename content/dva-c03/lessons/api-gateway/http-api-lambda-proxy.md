## The path of a request

A REST API method is a pipeline with four stops. The **method request** is what the client sends and what API Gateway checks (authorization, required parameters). The **integration request** is what API Gateway sends to the backend. The **integration response** is what the backend returns. The **method response** is what the client receives.

An **integration** is the choice of backend and of how much API Gateway rewrites between those stops. Proxy types pass things through. Non-proxy (custom) types make you set up the integration request and integration response, where you can map data in each direction.

| Type | Backend | Who shapes the data |
| --- | --- | --- |
| `AWS_PROXY` | Lambda function | Your function |
| `AWS` | AWS service action, or Lambda custom | Your mappings |
| `HTTP_PROXY` | HTTP endpoint | Client and backend directly |
| `HTTP` | HTTP endpoint | Your mappings |
| `MOCK` | None | API Gateway |

With the proxy types you write no mapping templates and have no integration response to set up (a REST API can still map request parameters in the integration request), so they are quick to build and can evolve with the backend without reconfiguring the API. That is why Lambda proxy is the recommended way to call a function. The custom types take more work, but they let you adapt an existing contract without touching the backend, and reuse mapping templates across backends with similar formats. On a REST API, to expose an AWS service action other than invoking a Lambda function, `AWS` is the only choice: there is no proxy version.

Two setup facts for Lambda apply to both Lambda types. The integration's HTTP method must be `POST`, whatever method the client uses, because that is how the Lambda invoke action is called. And API Gateway needs permission to call the function, either through a role in the integration's credentials or through the function's resource-based policy (see "Permissions and VPC access").

## Lambda proxy: what the function receives

With proxy integration the whole request arrives in `event`: method, path, headers, query string, path parameters, stage variables, request context and body. Order of parameters is not preserved.

```json
{
  "httpMethod": "GET",
  "path": "/orders/42",
  "headers": { "x-trace": "b" },
  "multiValueHeaders": { "x-trace": ["a", "b"] },
  "queryStringParameters": { "tag": "new" },
  "multiValueQueryStringParameters": { "tag": ["vip", "new"] },
  "pathParameters": { "id": "42" },
  "stageVariables": null,
  "requestContext": { "stage": "prod" },
  "body": null,
  "isBase64Encoded": false
}
```

Points that catch people out:

- `headers` and `queryStringParameters` hold **one value per name**. A repeated name keeps all its values only in the `multiValue...` versions.
- Values that are absent can be `null`, not an empty object. Guard before indexing.
- `body` is a **string**. Parse it yourself.

The proxy setup pairs well with a **greedy path** `{proxy+}` and the `ANY` method. `{proxy+}` matches a whole path hierarchy (`/a`, `/a/b/c`), while an ordinary variable such as `{id}` matches one segment. One method `ANY /{proxy+}` can hand every route below the root to one function that does its own routing. It does not match the root path `/`, which needs its own method.

## Lambda proxy: what the function must return

The response has a required shape:

```python
import json

def lambda_handler(event, context):
    params = event.get("queryStringParameters") or {}
    name = params.get("name")
    if not name:
        return {"statusCode": 400, "body": json.dumps({"error": "name is required"})}
    return {
        "statusCode": 200,
        "headers": {"Content-Type": "application/json"},
        "multiValueHeaders": {"Set-Cookie": ["a=1", "b=2"]},
        "body": json.dumps({"hello": name}),
    }
```

- `body` must be a string, so serialize objects.
- `headers` takes single values. Use `multiValueHeaders` for repeated names. If the same name and value are in both, the `multiValueHeaders` entry is the one kept.
- Binary content is returned Base64-encoded with `isBase64Encoded` set to `true`, and needs `*/*` configured as a binary media type.
- If the output does not match the format, the client gets **502 Bad Gateway**. A function that returns a bare string or object behind a proxy integration is the classic cause. An unhandled exception in the function also gives a 502.
- A client error is a normal return with a 4xx `statusCode`, not an exception. To also tell the client the error type, send it in a header such as `X-Amzn-ErrorType`.

API Gateway passes the status code you choose straight to the client. Lambda's own retry behavior does not apply here: for a synchronous caller like this, API Gateway relays the error back and the client decides what to do (see "Synchronous and asynchronous invocation").

## Lambda custom integration

With `AWS` type and a mapping template for the request's content type, the function receives only what the template builds (without one, the passthrough behavior decides, see "Authorizers, validation and errors"). It returns whatever it likes. Here the query string becomes a field of the event:

```bash
aws apigateway put-integration \
  --rest-api-id a1b2c3 --resource-id 2jf6xt --http-method GET \
  --type AWS --integration-http-method POST \
  --uri arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/arn:aws:lambda:us-east-1:123456789012:function:Greet/invocations \
  --request-templates '{"application/json":"{\"greeter\":\"$input.params(\u0027greeter\u0027)\"}"}' \
  --credentials arn:aws:iam::123456789012:role/apigInvokeRole
```

This is a sketch: `\u0027` is the JSON escape for a single quote, which avoids ending the shell string early, and the template does not escape the parameter value. You also need a method response for each status code and an integration response that maps to it. An integration response with an empty selection pattern is the default.

## Asynchronous invocation

Lambda is called synchronously by default, so the client waits. For long or batch work you can have a non-proxy integration invoke the function **asynchronously**: add the header `X-Amz-Invocation-Type` to the integration request with the static value `'Event'`. The method then returns without the function's result.

This fragment of a method definition shows only the relevant integration properties, not a complete template:

```yaml
Integration:
  Type: AWS
  IntegrationHttpMethod: POST
  RequestParameters:
    integration.request.header.X-Amz-Invocation-Type: "'Event'"
```

The inner quotes make it a literal value. To let each client choose, declare a method request header such as `InvocationType` and map it instead: `method.request.header.InvocationType`. Clients then send `Event` or `RequestResponse`.

Two consequences matter. The client learns nothing about success or failure from this response, so give it another way to find out, such as a job identifier and a status method that you design. And the function now follows asynchronous rules for retries, so it should be idempotent (see "Writing a function").

## Mock integrations

A **mock** integration answers from API Gateway without calling any backend. Teams use it to build against an API that is not finished yet, to test without paying for backend calls, and to answer CORS preflights. Gateway-generated error responses work the same way.

The integration request template picks the status code, and the matching integration response supplies the body:

```
{
  #if( $input.params('scope') == "internal" )
    "statusCode": 200
  #else
    "statusCode": 500
  #end
}
```

Mock integrations are REST only and are not meant for large response templates. If you need big or complex canned data, use a Lambda function instead.

## Time and size

The integration has a limited time to answer, from 50 milliseconds to 29 seconds by default on REST APIs, and the payload limit is 10 MB. A Lambda function may be allowed to run far longer than the API will wait, so a long function behind a synchronous method can finish its work after the client has already received a timeout. A client that retries then repeats the work. Asynchronous invocation avoids the wait, and a quota increase is possible for Regional and private APIs.

## How the exam asks about this

- *"502 Bad Gateway" with a proxy integration:* an unhandled error or a malformed output. Return `statusCode` and a string `body`.
- *Keep the backend unchanged but give clients a different request or response shape:* a non-proxy integration with mapping templates.
- *Front end needs an API before the backend exists, at no backend cost:* mock integration.
- *Long-running task, respond immediately, least new infrastructure:* non-proxy integration with the `'Event'` invocation type header.
- *One function serving many paths:* `{proxy+}` with `ANY`.

The traps: setting the integration HTTP method to match the client method instead of `POST`; looking for mapping templates on a proxy integration; reading only `queryStringParameters` when a name repeats; returning an object as `body`; and believing that a longer function timeout makes the API wait longer.

## Recap

- Proxy types pass data through (request parameter mapping is still possible); non-proxy types have an integration request and response to configure. On REST APIs, `AWS` service integrations are non-proxy only.
- Lambda proxy input includes single and multi-value maps, and a string body. Output needs `statusCode`, optional headers and a string `body`; anything else is a 502.
- Asynchronous invocation: non-proxy integration with `X-Amz-Invocation-Type: 'Event'`.
- Mock: no backend, REST only.
- The API stops waiting at its integration timeout, whatever the function's own timeout is.

## Sources

- [Choose an API Gateway API integration type](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-integration-types.html)
- [Lambda integrations for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-lambda-integrations.html)
- [Lambda proxy integrations in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-lambda-proxy-integrations.html)
- [Set up Lambda custom integrations in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-lambda-custom-integrations.html)
- [Set up asynchronous invocation of the backend Lambda function](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-lambda-integration-async.html)
- [Handle Lambda errors in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/handle-errors-in-lambda-integration.html)
- [Mock integrations for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/how-to-mock-integration.html)
- [Quotas for configuring and running a REST API in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html)
