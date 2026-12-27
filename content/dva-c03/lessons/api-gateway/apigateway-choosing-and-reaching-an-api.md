## Two products for request and response APIs

API Gateway has two kinds of RESTful API: **REST APIs** and **HTTP APIs**. The names mislead, because both serve HTTP requests with resources and methods. The real difference is the size of the feature set. HTTP APIs are deliberately minimal so that they can be sold at a lower price. REST APIs cost more and do more.

That gives a simple way to decide: start from what the scenario needs. If nothing in it requires a REST-only feature and cost matters, choose an HTTP API. If one requirement is REST-only, the question is settled.

| Need | REST API | HTTP API |
| --- | --- | --- |
| API keys, usage plans, per-client throttling | Yes | No |
| Request validation | Yes | No |
| Request body transformation | Yes | No |
| Response caching | Yes | No |
| Canary releases | Yes | No |
| AWS WAF, resource policies | Yes | No |
| Private or edge-optimized endpoint | Yes | No |
| Mock integrations, custom gateway responses | Yes | No |
| X-Ray tracing, execution logs | Yes | No |
| Automatic deployments | No | Yes |
| Private integration with AWS Cloud Map | No | Yes |

The overlap is also worth knowing, because a distractor often claims that only one side can do something. **Both** support Lambda functions, public HTTP endpoints and AWS services as backends, private integrations with Network and Application Load Balancers, IAM authorization, Lambda authorizers, JWT authorizers (including with Amazon Cognito as the issuer), custom domain names, mutual TLS, CORS, request parameter transformation, CloudWatch metrics and access logs to CloudWatch Logs.

## Endpoint types

An endpoint type describes the hostname of the API and the path traffic takes to reach it. REST APIs offer three. HTTP APIs offer only Regional.

- **Edge-optimized** is the default for REST APIs. Requests typically go to the nearest CloudFront point of presence first, which can help when clients are spread around the world.
- **Regional** is meant for clients in the same Region, such as an EC2 instance calling an API next to it, or a small number of clients with heavy demand. It avoids the extra connection overhead.
- **Private** is reachable only from a VPC, through an interface VPC endpoint.

Two details follow from the edge layer and appear in troubleshooting scenarios. An edge-optimized API **capitalizes HTTP header names** (`cookie` arrives as `Cookie`), while Regional and private endpoints pass header names through unchanged. CloudFront also sorts cookies by name before forwarding them. Code that reads headers should therefore not depend on their case.

Custom domain names differ too. On an edge-optimized API the name applies across all Regions. On a Regional API it belongs to one Region, so you can deploy the same API in several Regions under the same domain name and let Route 53 send each client to the one with the lowest latency (latency-based routing).

A geographically spread audience does not force the edge-optimized type. You can use a Regional API with your own CloudFront distribution in front, which keeps the distribution under your control instead of the one the service manages for you.

## The limits that shape a design

For REST APIs, two quotas decide many scenarios:

- **Payload size** is 10 MB and cannot be increased.
- **Integration timeout**, the time the backend has to answer, is configurable from 50 milliseconds to 29 seconds. For Regional and private APIs it can be raised above 29 seconds on request, which might require lowering your account's Region-level throttle quota. For edge-optimized APIs it cannot be raised.

A backend that needs longer than the timeout needs a different design (such as accepting the request and doing the work asynchronously, covered in the next lesson) or, on a Regional or private API, a quota increase.

## Private APIs

A **private API** is a REST API that can only be called from inside a VPC. You create an **interface VPC endpoint** (a network interface in your VPC, powered by AWS PrivateLink), and traffic stays on the Amazon network. On-premises clients can use it too, by connecting to the VPC with Direct Connect.

Access is controlled at two places:

- The API's **resource policy**, with `aws:SourceVpc` or `aws:SourceVpce` conditions, limits which VPCs or endpoints may call the API.
- A **VPC endpoint policy** controls what can be reached through the endpoint.

```json
{
  "Effect": "Deny",
  "Principal": "*",
  "Action": "execute-api:Invoke",
  "Resource": "arn:aws:execute-api:us-east-1:123456789012:a1b2c3/*",
  "Condition": { "StringNotEquals": { "aws:SourceVpce": "vpce-0abc1234" } }
}
```

This is a sketch of one statement: it rejects calls that did not come through that endpoint, and a complete policy also needs a statement that allows the calls you want. A resource policy is part of the API, so redeploy after changing it.

Some behaviors to remember:

- **Private DNS** on the VPC lets clients call the API by its normal name, without extra headers. The side effect is that the default endpoint of *public* APIs stops resolving from that VPC. If you need both, turn private DNS off and create a private hosted zone in Route 53 for each private API.
- **Associating** the VPC endpoint with the API creates a Route 53 alias record that simplifies invocation.
- One VPC endpoint can serve many private APIs.
- Private APIs support TLS 1.2 only, and a private API cannot be converted to edge-optimized.

Do not confuse a private API with a **private integration**. A private API restricts who can call *in*. A private integration lets an API, public or not, call a load balancer or service *inside* a VPC.

## CORS: letting a browser call the API

A browser blocks a script from reading a response from another origin unless the server allows it. A different domain, subdomain, port or protocol all count as a different origin. The symptom in a scenario is an error such as "Cross-Origin Request Blocked" while the same call works from `curl` or a server.

Browsers split cross-origin requests in two. A **simple** request (`GET`, `HEAD` or `POST`, a form or plain-text content type, no custom headers, among other conditions) goes straight through, and only its response needs `Access-Control-Allow-Origin`. Everything else, such as a `PUT`, a custom header or a JSON body, is preceded by a **preflight**: an `OPTIONS` request that must be answered with the allowed origins, methods and headers before the real request is sent.

Where you fix it depends on the API and integration type.

| API and integration | Who supplies the CORS headers |
| --- | --- |
| REST, non-proxy | API Gateway: `OPTIONS` mock method plus response headers |
| REST, Lambda or HTTP proxy | Your backend (the preflight can also be a mock method) |
| HTTP API with CORS configured | API Gateway |

**REST API, non-proxy integration.** Create an `OPTIONS` method with a **mock integration** that returns the three `Access-Control-Allow-*` headers, and also return `Access-Control-Allow-Origin` on the real methods, at least for 200 responses. The console's enable-CORS action does this, though it sometimes needs manual fixes.

**REST API, proxy integration.** A proxy integration has no integration response for API Gateway to decorate, so the backend must return `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers` itself. The `OPTIONS` preflight must also be answered, either by the function or by a mock method. Turning on CORS in front of a proxy method does not change what the function sends back.

```python
import json

def lambda_handler(event, context):
    return {
        "statusCode": 200,
        "headers": {
            "Access-Control-Allow-Origin": "https://www.example.com",
            "Access-Control-Allow-Methods": "OPTIONS,GET,PUT",
            "Access-Control-Allow-Headers": "Content-Type",
        },
        "body": json.dumps({"ok": True}),
    }
```

Add the headers to the error responses the function produces too, so that the browser lets your script read them. A 4XX or 5XX generated by API Gateway itself (a failed authorizer, a throttle, a timeout) never reaches your code: add the CORS headers to those through **gateway responses**.

**HTTP API.** Set a CORS configuration on the API. API Gateway then answers preflight requests by itself, even with no `OPTIONS` route, adds the headers to integration responses, and **ignores CORS headers returned by the backend**. The request must carry an `Origin` header for the headers to come back.

```bash
aws apigatewayv2 update-api --api-id a1b2c3 \
  --cors-configuration AllowOrigins="https://www.example.com",AllowMethods="GET,PUT",AllowHeaders="content-type,authorization"
```

One special case: with a `$default` route protected by an authorizer, that route also catches `OPTIONS` requests, and preflights need to get through without authorization. Add an `OPTIONS /{proxy+}` route without authorization and give it an integration. It takes priority over `$default`.

## How the exam asks about this

- *"Lowest cost" or "simplest", with a Lambda backend and token-based sign-in:* HTTP API with a JWT authorizer. Check that no requirement is REST-only.
- *API keys, quotas per customer, validation, caching, WAF or a private endpoint:* REST API.
- *Only internal applications in a VPC (or on premises over Direct Connect) may call it:* private REST API with a resource policy. A public API with a hidden URL is not private.
- *Works in `curl`, fails in the browser:* CORS. The fix depends on REST or HTTP and on proxy or non-proxy.
- *Headers look different after changing endpoint type:* edge-optimized capitalization.

The traps: choosing an HTTP API and then needing a usage plan; enabling CORS in the console for a proxy integration and leaving the function unchanged; returning CORS headers from a function behind an HTTP API that already has a CORS configuration (they are ignored); confusing a private integration with a private API; and asking to raise the timeout of an edge-optimized API, which is not possible.

## Recap

- HTTP APIs are cheaper and smaller. API keys, usage plans, validation, body transformation, caching, canaries, WAF, mocks and private endpoints need a REST API.
- REST endpoint types: edge-optimized (default), Regional, private. HTTP APIs are Regional only.
- REST integration timeout: up to 29 seconds, raisable only for Regional and private. Payload: 10 MB.
- Private API: REST only, interface VPC endpoint, restricted by resource and endpoint policies.
- CORS: proxy integration means the backend sends the headers; HTTP API configuration means API Gateway does.

## Sources

- [Choose between REST APIs and HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html)
- [API endpoint types for REST APIs in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-endpoint-types.html)
- [Quotas for configuring and running a REST API in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html)
- [Private REST APIs in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-private-apis.html)
- [CORS for REST APIs in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/how-to-cors.html)
- [Configure CORS for HTTP APIs in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-cors.html)
