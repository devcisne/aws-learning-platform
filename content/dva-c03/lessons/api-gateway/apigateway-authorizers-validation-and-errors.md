## Stop bad requests early

Before your backend runs, API Gateway can refuse a caller it does not accept and a request that is malformed. After the backend runs, it can turn failures into the status codes and bodies your clients expect. All three reduce code in the backend, and the first two keep it from running for requests that were going to fail.

## Who may call

Both REST and HTTP APIs can authorize with **IAM** (for callers that have AWS credentials and permission to invoke the API), with a **Lambda authorizer**, or with a **JWT authorizer**. Amazon Cognito user pools can be the identity provider, and REST APIs also offer a Cognito authorizer. An API key is **not** on this list: it identifies a client for usage plans and is covered in the throttling lesson.

## Lambda authorizers

A Lambda authorizer (formerly custom authorizer) is a function of yours that API Gateway calls before the method. On a REST API it inspects the caller and returns an **IAM policy** plus a **principal identifier**. API Gateway evaluates the policy: deny means **403**, allow means the method runs. Use one for custom schemes, such as a proprietary token checked against your own database, or to call an external OAuth or SAML provider.

REST APIs have two types:

| Type | Receives | Cache key |
| --- | --- | --- |
| `TOKEN` | A bearer token from one header | That header |
| `REQUEST` | Headers, query strings, stage variables, context | The identity sources you list |

`REQUEST` is the recommended one, because it can decide using several inputs and cache on several of them. Note these behaviors:

- With identity sources listed on a `REQUEST` authorizer, a request missing any of them gets **401** without the function being called, with or without caching.
- A `TOKEN` authorizer can have a validation regular expression that rejects badly formed tokens before invoking the function.
- **Authorization caching** reuses the returned policy, so the function is not called again for the same key. The cached policy is applied to later requests, so it must cover **every method and resource** the caller may use. A policy naming only the first method called makes other methods fail for that caller while the entry lasts.

```python
def lambda_handler(event, context):
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    partner = find_partner(headers.get("x-partner-token"))  # your own lookup
    if partner is None:
        raise Exception("Unauthorized")  # 401
    stage_arn = "/".join(event["methodArn"].split("/")[:2])
    return {
        "principalId": partner,
        "policyDocument": {
            "Version": "2012-10-17",
            "Statement": [{
                "Effect": "Allow",
                "Action": "execute-api:Invoke",
                "Resource": stage_arn + "/*",  # safe to cache: covers all methods
            }],
        },
        "context": {"partnerId": partner},
    }
```

This is a sketch for partners that may call every method of the stage; `find_partner` is yours to write. The optional `context` object holds strings, numbers or booleans that the backend receives as `$context.authorizer.*`, which is one way to hand sensitive values to an integration.

### On HTTP APIs

HTTP API Lambda authorizers have no `TOKEN` type. You choose a **payload format version**: `1.0`, compatible with REST, expects an IAM policy, while `2.0` can return either a policy or, with **simple responses** enabled, `{"isAuthorized": true}` plus an optional `context`. Identity sources are optional. If you list them and a request lacks them, the client gets **401** and the function is not called.

## Cognito user pool authorizers

When your users sign in to an **Amazon Cognito user pool**, a REST API can check their tokens with no function of yours. Create an authorizer of type `COGNITO_USER_POOLS` for the pool, enable it on methods, and deploy. The client signs in to the pool, then sends an **identity token** or an **access token**, typically in the `Authorization` header. The identity token authorizes on claims about the signed-in user, and the access token on custom scopes. A Lambda proxy function can use the claims, which API Gateway exposes as `$context.authorizer.claims.*`.

## JWT authorizers

A **JWT authorizer** validates a JSON Web Token from an OpenID Connect or OAuth 2.0 provider with no code. On an HTTP API you give it an identity source, an **issuer** and an **audience**. API Gateway checks the signature against the issuer's published keys (RSA-based algorithms only), then the claims: the issuer must match, `aud` (or `client_id` when there is no `aud`) must match an audience, and the time claims must be valid.

A route can also require **scopes**, and the token needs at least one of them. A token that fails validation gets **401**; a valid token lacking the scope gets **403**. Claims reach a Lambda function in `event.requestContext.authorizer.jwt.claims`.

Since access tokens and ID tokens are both JWTs, requiring scopes is the recommended way to accept access tokens only. API Gateway can cache the issuer's public key for up to two hours, so keep the old and new signing keys valid for a while when rotating.

```bash
aws apigatewayv2 create-authorizer --name users --api-id a1b2c3 \
  --authorizer-type JWT --identity-source '$request.header.Authorization' \
  --jwt-configuration Audience=abc123,Issuer=https://cognito-idp.us-east-2.amazonaws.com/us-east-2_EXAMPLE
```

## Request validation

REST APIs can run **basic validation** on a method and reject a failing request with **400** before the integration is called. It checks either or both of:

- **Parameters:** the required path, query and header parameters exist and are not blank. It does **not** check their type or format.
- **Body:** the payload matches a **model**, which is a JSON Schema (draft 4), chosen by content type.

```json
{
  "$schema": "http://json-schema.org/draft-04/schema#",
  "type": "object",
  "required": ["productId", "quantity"],
  "properties": {
    "productId": { "type": "string" },
    "quantity": { "type": "integer", "minimum": 1 }
  }
}
```

You create a **request validator**, add it to the API and assign it to methods. One trap: if the request's content type has no matching model, the body is **not validated at all**. Setting the model's content type to `$default` applies it to any content type. HTTP APIs have no request validation.

## Reshaping requests and responses

**Parameter mapping** copies or sets headers, query strings and path values, for example `method.request.header.puppies` into an integration header with another name. On REST APIs it works in the integration request for proxy and non-proxy integrations, but changing the **response** needs a non-proxy integration.

**Mapping templates** rewrite bodies. They are written in Velocity Template Language (VTL), use JSONPath to read the payload, and are selected by `Content-Type`. This is a REST feature of non-proxy integrations.

```
#set($in = $input.path('$'))
{
  "dogId": "dog_$in.id",
  "age": $in.age,
  "table": "${stageVariables.tableName}"
}
```

This is a sketch that assumes numeric `id` and `age`. What happens to a content type with no template is set by the **passthrough behavior**:

- `WHEN_NO_MATCH` (the default): the raw body passes through unchanged.
- `WHEN_NO_TEMPLATES`: it passes through only if the integration has no templates at all; otherwise the request is rejected with **415**.
- `NEVER`: the request is rejected with **415**.

Templates have limits of their own (size, loop iterations), and when a proxy integration can do the job, it is the recommended choice.

## Turning errors into status codes

Behind a proxy integration, the function sets `statusCode` itself. Behind a **custom** Lambda integration a function error still comes back as **200 OK** unless you map it, which surprises everyone once.

Each integration response can carry a **selection pattern** (the console calls it the Lambda error regex). API Gateway matches it, as a Java regular expression, against the error's **`errorMessage`**, not the error type or stack trace.

```python
raise Exception("BadRequest: quantity must be positive")
```

```bash
aws apigateway put-integration-response --rest-api-id a1b2c3 \
  --resource-id x3o5ih --http-method POST \
  --status-code 400 --selection-pattern "BadRequest.*"
```

Also declare `400` on the **method response**, or the call fails with a configuration error. An unmatched error goes to the default integration response. Avoid `.*` on a specific status, because it matches everything, including no error, and so replaces the default.

For structured errors, put a JSON **string** in the error message. A header mapping can read its fields directly, for example `integration.response.body.errorMessage.httpStatus`. A body mapping template sees only a string, so it must parse it first, with `$util.parseJson($input.path('$.errorMessage'))`.

## Gateway responses

Errors produced by API Gateway itself, before or instead of your backend, are **gateway responses**. On REST APIs you can customize their status, headers and body.

| Response type | Default | Typical cause |
| --- | --- | --- |
| `BAD_REQUEST_BODY` / `..._PARAMETERS` | 400 | Validation failed |
| `UNAUTHORIZED` | 401 | Authorizer could not authenticate |
| `ACCESS_DENIED` | 403 | Policy, scope or claim denied |
| `MISSING_AUTHENTICATION_TOKEN` | 403 | Also an unsupported method or path |
| `INTEGRATION_TIMEOUT` | 504 | Backend too slow |

Others cover throttling (429), a too-large request (413) and authorizer failures (500). `DEFAULT_4XX` and `DEFAULT_5XX` are the fallbacks. The fourth row is a favorite: a mistyped path returns "missing authentication token", not 404.

## How the exam asks about this

- *Custom or third-party token scheme, or a lookup in your own store:* Lambda authorizer.
- *Standard OIDC or OAuth tokens with the least code:* JWT authorizer.
- *Cognito user pool sign-in in front of a REST API, no code:* Cognito user pool authorizer.
- *Reject incomplete requests before the function, without code:* request validation with a model.
- *Errors arrive as 200:* selection patterns on a custom integration, or a `statusCode` in proxy.
- *One method works, the next returns 403 with the same token:* a cached policy that is too narrow.

The traps: using API keys as authentication; expecting validation to check parameter formats; matching the selection pattern against the exception class; forgetting the method response; and picking request validation or gateway responses for an HTTP API.

## Recap

- REST Lambda authorizer returns a policy and principal; cached policies must cover everything the caller may use. HTTP API authorizers can return a simple yes or no.
- Cognito user pool authorizer (REST): identity or access token, claims in `$context.authorizer.claims`.
- JWT authorizer: issuer, audience, scopes, no code. 401 for a bad token, 403 for a missing scope.
- Validation (REST): required parameters present, body matches JSON Schema, 400 before the backend.
- Selection patterns match `errorMessage`; without mapping a custom integration returns 200.
- Gateway responses cover errors API Gateway generates, including 403 for unknown paths.

## Sources

- [Use API Gateway Lambda authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-use-lambda-authorizer.html)
- [Control access to HTTP APIs with AWS Lambda authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-lambda-authorizer.html)
- [Use Amazon Cognito user pool as authorizer for a REST API](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-integrate-with-cognito.html)
- [Control access to HTTP APIs with JWT authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)
- [Choose between REST APIs and HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html)
- [Request validation for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-method-request-validation.html)
- [Parameter mapping for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/rest-api-parameter-mapping.html)
- [Mapping template transformations](https://docs.aws.amazon.com/apigateway/latest/developerguide/models-mappings.html)
- [Handle Lambda errors in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/handle-errors-in-lambda-integration.html)
- [Gateway response types](https://docs.aws.amazon.com/apigateway/latest/developerguide/supported-gateway-response-types.html)
- [Use stage variables](https://docs.aws.amazon.com/apigateway/latest/developerguide/stage-variables.html)
