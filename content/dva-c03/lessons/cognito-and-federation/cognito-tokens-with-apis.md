## The token is the request's proof

Once a user (or a machine) has tokens, the client calls your API with one of them as a bearer token, usually in the `Authorization` header. Something on the server side then has to decide two things: is this token genuine and current, and does it permit **this** operation? You can let AWS do the first and much of the second, or do both in your code.

The API Gateway topic teaches how each authorizer works, what it returns and how its errors look. Here the question is which token to send and what has to be set up on the Cognito side.

| Where the check runs | Fits when |
| --- | --- |
| Cognito authorizer (REST API) | Users come from a user pool, no code |
| JWT authorizer (REST or HTTP API) | Standard JWT checks and scopes, no code |
| Lambda authorizer | Custom logic on claims or other data |
| Your application code | No managed authorizer in front |

## Cognito authorizer: ID token or access token

A REST API can have an authorizer of type `COGNITO_USER_POOLS`. Whether a method expects an ID token or an access token is decided by one setting on the method, **Authorization Scopes**:

- **Left empty**, API Gateway treats the token as an **ID token** and verifies the identity against the user pool.
- **Filled in**, API Gateway treats the token as an **access token** and requires at least one of the listed scopes. If none matches, the call fails with `401 Unauthorized`.

So the frequent failure "we send a valid token and still get 401" often means the wrong token type for the method's setting. Claims from the token reach the backend as `$context.authorizer.claims`, so a backend can read `sub` or `email` without parsing anything.

Two details for the console: the test-invoke feature works only with an ID token, and the optional token validation expression checks the `aud` claim, so it rejects access tokens that have none. After changing authorizer settings, **redeploy** the API. The user pool may belong to another account.

This authorizer accepts tokens from **any app client** in the pool. If only some applications may call the API, require a scope that only they can request, or use a JWT authorizer that lists the client IDs.

## Scopes and resource servers

An ID token says who someone is. To say what a caller may do on your API, define a **resource server** in the user pool: a name, an identifier such as `photos`, and custom scopes such as `read` and `write`. The scopes are then written `photos/read` and `photos/write`. Associate them with the app clients that may request them.

Then:

1. The app requests the scopes from the authorization server (authorization code or client credentials), or a pre token generation trigger adds them.
2. The access token carries them in its `scope` claim.
3. The API requires the right scope per method, for example `photos/read` on `GET` and `photos/write` on `POST`.

At the token endpoint, requesting a scope the app client is not allowed to have fails the whole request rather than returning a token with the rest. (For the authorize endpoint the documentation is inconsistent, so do not rely on either behavior there.)

**Resource binding** goes one step further. With managed login, the app can add `resource=<API URL>` to the authorize request, and the access token's `aud` claim becomes that URL, so an API can refuse tokens meant for another one. It is not available to client credentials or SDK sign-in.

## JWT authorizers and Cognito

Both REST and HTTP APIs have JWT authorizers. On an **HTTP API**, give it the user pool as the **issuer** and, normally, the app client ID as the **audience**:

```bash
# issuer: https://cognito-idp.<region>.amazonaws.com/<userPoolId>
aws apigatewayv2 create-authorizer --name cognito --api-id a1b2c3 \
  --authorizer-type JWT --identity-source '$request.header.Authorization' \
  --jwt-configuration Audience=1example23456789,Issuer=https://cognito-idp.us-east-1.amazonaws.com/us-east-1_EXAMPLE
```

This works for both token types because an HTTP API compares the audience with `aud`, or with `client_id` when there is no `aud`. The exception is a resource-bound access token: its `aud` is the API's URL, so configure that URL as the audience instead. Since both ID and access tokens would pass the basic checks, require scopes on routes that should accept only access tokens.

A **REST API** JWT authorizer differs: for a Cognito access token it checks `client_id` against your audiences, so list app client IDs, not the API's URL. It can also require additional **claim values** with no code, and one authorizer can trust several issuers. A missing scope or a failed claim rule returns `403`, whereas the Cognito authorizer answers a scope mismatch with `401`.

## Groups and finer rules

User pool **groups** appear in the `cognito:groups` claim of both tokens. They suit coarse roles such as `admins` and `editors`. A scope describes what the application was granted; a group describes what kind of user this is.

The Cognito authorizer decides on the token's validity and scopes, so a group rule is yours to apply. For a rule on a claim, a REST API JWT authorizer can require it. When access depends on logic it cannot express, or on a record in your database, use a **Lambda authorizer** (or check in the backend). Another route is IAM authorization, where an identity pool gives each group its own IAM role. Amazon Verified Permissions is a managed option for policy-based decisions, used from a Lambda authorizer.

## Verifying tokens yourself

If your own server receives the token, decoding it is not verification. Check all of these:

1. The **signature**, using the public key whose `kid` matches the token header. The keys are published at `https://cognito-idp.<region>.amazonaws.com/<userPoolId>/.well-known/jwks.json`. ID and access tokens are signed with different keys.
2. `exp` is in the future.
3. `iss` is your user pool.
4. `aud` (ID token) or `client_id` (access token) is your app client.
5. `token_use` is the kind you accept.
6. For access tokens, the scope the operation needs.

Cache the public keys by `kid`. If a token has the right issuer but an unknown `kid`, the keys may have rotated, so refresh the cache. Do not call a Cognito API just to learn whether a token expired; `exp` already says so.

For Node.js, AWS recommends the `aws-jwt-verify` library:

```javascript
import { CognitoJwtVerifier } from "aws-jwt-verify";

// Create once and reuse across requests, so its key cache is useful.
const verifier = CognitoJwtVerifier.create({
  userPoolId: "us-east-1_EXAMPLE",
  tokenUse: "access",
  clientId: "1example23456789",
});

export async function authorize(token) {
  const claims = await verifier.verify(token); // throws if not acceptable
  const scopes = (claims.scope ?? "").split(" ");
  if (!scopes.includes("photos/write")) throw new Error("Forbidden");
  return claims.sub;
}
```

Remember that this check is offline, so a revoked token passes it until it expires.

## Other places tokens are used

- An **Application Load Balancer** can sign users in with a user pool itself. It passes the user claims to your targets in the `x-amzn-oidc-data` header, which your application must verify. It is not one of the pool's own tokens, so follow the load balancer's documentation rather than the steps above.
- **AWS AppSync** GraphQL APIs can authorize with user pool tokens.
- If an API uses **IAM authorization** (`AWS_IAM` on a REST method), a user pool token is not what it wants. The client exchanges the token at an identity pool and signs the request with the credentials.

## How the exam asks about this

- *"REST API, users in a user pool, least code."* Cognito user pool authorizer.
- *"Different clients may read or write."* Resource server with custom scopes, and access tokens.
- *"A valid access token gets 401."* Scopes not configured on the method (so an ID token is expected), or no listed scope in the token.
- *"A valid ID token gets 401 after scopes were added."* The method now expects an access token.
- *"Only members of a group may call."* A claim rule on a REST API JWT authorizer, a Lambda authorizer, or group roles with IAM authorization.
- *"The API requires IAM authorization."* Identity pool credentials.

The traps: sending the refresh token to an API; trusting a decoded payload; verifying the signature but not `token_use` or the app client; using scopes from an SDK sign-in that never had them; and forgetting to redeploy.

## Recap

- No scopes on a Cognito authorizer method means ID token; scopes mean access token.
- Resource servers define custom scopes; groups describe users.
- JWT authorizer: the pool as issuer, the app client as audience (an HTTP API uses the resource URL for a bound token).
- Verify signature, expiry, issuer, audience, token use and scope.
- IAM authorization needs AWS credentials, not tokens.

## Sources

- [Control access to REST APIs using Amazon Cognito user pools as an authorizer](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-integrate-with-cognito.html)
- [Integrate a REST API with an Amazon Cognito user pool](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-enable-cognito-user-pool.html)
- [Control access to HTTP APIs with JWT authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)
- [Control access to REST APIs using JWT authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/rest-api-jwt-authorizer.html)
- [Accessing resources with API Gateway after sign-in](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-accessing-resources-api-gateway-and-lambda.html)
- [Scopes, M2M, and resource servers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-define-resource-servers.html)
- [Adding groups to a user pool](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-user-groups.html)
- [Verifying JSON web tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-verifying-a-jwt.html)
- [The token endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/token-endpoint.html)
