## Two questions, two components

Amazon Cognito has two parts that answer different questions, and most exam mistakes come from mixing them up.

- **Who is this user?** A **user pool** is a user directory and an OpenID Connect (OIDC) identity provider. It handles sign-up and sign-in and issues JSON web tokens (JWTs) to your app.
- **What AWS resources may this user reach?** An **identity pool** takes proof that someone signed in (or nothing at all, for a guest) and returns temporary AWS credentials.

| Need | User pool | Identity pool |
| --- | --- | --- |
| Store user profiles | Yes | No |
| Issue ID and access tokens | Yes | No |
| Issue AWS credentials | No | Yes |
| Serve guests with no sign-in | No | Yes |

Neither one requires the other. A user pool can protect your own API with no identity pool at all, and an identity pool can accept a SAML, OIDC or social provider directly, with no user pool. You combine them when your app signs users in **and** those users must call AWS services such as S3 or DynamoDB themselves: the user pool authenticates, then the app exchanges a user pool token at the identity pool.

The deciding phrase is usually what the client calls next. If it calls **your API**, tokens are enough. If it calls **an AWS service directly**, it needs credentials to sign the request, and a user pool token is not an AWS credential.

This lesson covers the tokens. Later lessons in this topic cover hosted sign-in and federation, APIs, Lambda triggers and identity pools.

## Three tokens, three jobs

A successful sign-in returns an **ID token**, an **access token** and a **refresh token**.

| Token | Says | Used for |
| --- | --- | --- |
| ID | Who the user is | Your app and back end reading the profile |
| Access | What the bearer may do | Authorizing API calls |
| Refresh | The session may continue | Getting new ID and access tokens |

The ID and access tokens are JWTs: a header, a payload and a signature, separated by dots. The header and payload are only base64url-encoded, so anyone holding the token can read them and can also edit them. Only the signature shows that the user pool issued exactly that content. The refresh token is different: it is encrypted and opaque, and only the user pool can read it. Treat all three as sensitive, because they can contain personal information.

### What is inside

A trimmed ID token payload:

```json
{
  "sub": "a1b2c3d4-5678-90ab-cdef-1234567890ab",
  "iss": "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_ExAmPlE",
  "aud": "6o7h8i9jexampleclientid",
  "token_use": "id",
  "cognito:groups": ["editors"],
  "email": "maria@example.com",
  "exp": 1759348800
}
```

- `sub` is the stable identifier of the user. A username might not be unique, so key your data on `sub`.
- `iss` names the user pool that issued the token.
- The app client that authenticated the user appears as `aud` in an ID token and as `client_id` in an access token. An access token has an `aud` claim only if the app bound it to an API, or a pre token generation trigger added the client ID as `aud`.
- `token_use` is `id` or `access`. Check it, or your API may accept the wrong kind of token.
- `cognito:groups` appears in **both** tokens, so either can drive group-based decisions.
- User attributes such as `email` belong to the ID token. Custom attributes are prefixed `custom:` and are written as strings whatever their type.
- The access token carries `scope`, a space-separated list of what the token permits, and `username`.

The set of claims is not fixed: it depends on how the user signed in, their groups and the features of the pool. Write parsing code that ignores claims it does not know and copes with optional ones being absent.

### Scopes depend on how you signed in

This one surprises people. An access token from a sign-in made with the **user pools API** (for example `InitiateAuth` from an SDK) contains only one scope, `aws.cognito.signin.user.admin`. That scope lets the user read and change their own profile and settings through the user pools API. It does not grant anything on your API.

For a signed-in user, custom scopes such as `photos/read` come from the user pool's OAuth 2.0 authorization server, which needs a domain, or from a Lambda trigger. Machine clients can also get them without a domain. Both are covered later.

## Lifetimes and refreshing

ID and access token expiry can each be set between **5 minutes and 1 day**, per app client (an app client is the configuration for one application that uses the pool). The refresh token lasts **30 days by default** and can be set from 60 minutes to 10 years.

The pattern is short-lived ID and access tokens plus a longer refresh token: a stolen access token is useful only briefly, and the user does not have to type a password again. To refresh, an app can use the `GetTokensFromRefreshToken` operation, the `REFRESH_TOKEN_AUTH` flow of `InitiateAuth` or `AdminInitiateAuth`, or the `refresh_token` grant at the token endpoint. A refresh normally returns new ID and access tokens and leaves the refresh token as it was.

**Refresh token rotation** issues a new refresh token with each refresh and invalidates the old one. AWS recommends it. Three consequences are testable:

- The new refresh token lasts only for what remains of the original period. Rotation does not extend the session.
- A grace period of up to 60 seconds can be set so a retried request with the old token still works.
- `REFRESH_TOKEN_AUTH` is not available with rotation on. Use `GetTokensFromRefreshToken`.

One catch with hosted sign-in: the sign-in pages keep a browser session cookie, valid for one hour by default. Setting a very short access token lifetime does not force a new password prompt while that cookie lasts.

## Ending a session

Because a JWT carries its own expiry and signature, anyone can validate it offline. That is efficient, and it is also why signing out is subtle.

| Action | Who authorizes it | Effect |
| --- | --- | --- |
| `RevokeToken` or the revoke endpoint | Holder of the refresh token | That session's tokens |
| `GlobalSignOut` | The user's access token | All of the user's tokens |
| `AdminUserGlobalSignOut` | IAM credentials | All tokens of any user |

Revocation must be enabled on the app client, which is the default for new ones. After revocation, Cognito's own token-authorized APIs refuse the tokens. **A JWT library that checks only signature and expiry still accepts them** until they expire. If your API has to honor sign-out sooner, it must check the token's status with Cognito (for example with `GetUser`, which needs a token that has the `aws.cognito.signin.user.admin` scope), or you keep access token lifetimes short and accept the window.

Global sign-out does not clear the hosted sign-in **session cookie** in the browser, so the user can sign in again without a prompt until it expires. Redirect them to the logout endpoint, which clears it. With session tracking enabled, the two global sign-out calls also revoke the user's SSO sessions.

Disabling a user account also revokes that user's refresh and access tokens, and enabling the account again does not bring them back.

## Multi-factor authentication

A user pool can require a second factor for users it authenticates itself, including SMS messages and time-based one-time passwords (TOTP) from an authenticator app. Users who sign in through an external provider do not get user pool MFA: their authentication belongs to that provider, so enforce it there.

## How the exam asks about this

- *"Users upload directly to S3 from the app."* Identity pool for credentials. A user pool alone is the trap.
- *"Add sign-up, sign-in and password reset with the least code."* User pool. An identity pool stores no profiles.
- *"Guests may read some content before signing in."* Identity pool with a guest role.
- *"The app must call the company's API with the user's permissions."* Access token with scopes, not the refresh token and not AWS credentials.
- *"The back end needs the user's email."* It is a claim of the ID token.
- *"A signed-out user can still call the API."* Offline verification cannot see revocation.
- *"Users must not be asked to sign in every hour, but access tokens must be short-lived."* Refresh token.

The traps: treating a user pool token as AWS credentials; decoding a JWT and trusting it without checking the signature; expecting SDK sign-in to return custom scopes; and expecting rotation to keep a session alive forever.

## Recap

- User pool: authentication and tokens. Identity pool: AWS credentials. Either can be used alone.
- ID token describes the user, access token authorizes, refresh token renews.
- `sub` identifies the user; `token_use` tells the tokens apart; `cognito:groups` is in both.
- API sign-in gives only the `aws.cognito.signin.user.admin` scope.
- ID and access: 5 minutes to 1 day. Refresh: 30 days by default.
- Revocation does not change what an offline verifier accepts.
- To sign out of hosted sign-in, also send the user to the logout endpoint.

## Sources

- [What is Amazon Cognito?](https://docs.aws.amazon.com/cognito/latest/developerguide/what-is-amazon-cognito.html)
- [Understanding user pool JSON web tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-with-identity-providers.html)
- [Understanding the identity (ID) token](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html)
- [Understanding the access token](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-access-token.html)
- [Refresh tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-refresh-token.html)
- [Ending user sessions with token revocation](https://docs.aws.amazon.com/cognito/latest/developerguide/token-revocation.html)
- [Verifying JSON web tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-verifying-a-jwt.html)
