## Sign-in pages you do not have to build

You can give a user pool a **domain**, either a Cognito-provided prefix or your own. With a domain you get **managed login**: ready-made pages for sign-up, sign-in, MFA and password reset, plus an OAuth 2.0 authorization server with public endpoints. Your app sends the browser there and gets the user back at a **callback URL** that you registered on the app client. (The older version of these pages is called the hosted UI.) With managed login, each app client also needs a **style** assigned before its pages are available, which is easy to miss when you create the client through the API or infrastructure as code.

The alternative is your own forms calling the user pools API through an SDK. That gives full control of the interface, but it cannot sign in users from external providers, and on its own it issues access tokens with no custom scopes.

A redirect URI must be pre-registered and must use HTTPS, except for `localhost` and loopback addresses used in testing. App schemes such as `myapp://example` are allowed.

## OAuth 2.0 grants

A **grant** is the way an application obtains tokens. You choose which grants each app client allows.

| Grant | Who it is for | Returns |
| --- | --- | --- |
| Authorization code | A user in a browser | ID, access and refresh |
| Implicit (legacy) | A user in a browser | ID and access, in the URL |
| Client credentials | An application with no user | Access only |

An app client cannot combine client credentials with either of the user grants.

### Authorization code

The browser goes to `/oauth2/authorize` with `response_type=code`. After sign-in, the user pool redirects to your callback with a short-lived **code** (valid five minutes), and your app exchanges it at `/oauth2/token` for the tokens. The tokens never appear in the address bar, which is why this is the recommended grant and the only one through the authorization server that returns all three.

Parameters worth knowing:

- `scope`: what you want in the access token. An ID token is returned only if you request `openid`, and `email`, `phone` and `profile` require `openid` too.
- `state`: a value echoed back to you, used against cross-site request forgery.
- `nonce`: a value copied into the ID token, used against replay.

The **implicit** grant (`response_type=token`) puts tokens straight into the redirect URL, where they can be intercepted, and gives no refresh token. Treat it as a wrong answer unless a question is about replacing it.

### PKCE for public clients

A server can keep a client secret. A single-page app or a mobile app runs on the user's device and is normally a **public client**, an app client with no secret. That leaves a gap: whoever intercepts the authorization code could redeem it.

**Proof Key for Code Exchange (PKCE)** closes it. For each sign-in the app invents a random `code_verifier`, sends only its SHA-256 hash (the `code_challenge`) to the authorize endpoint, and later sends the verifier itself to the token endpoint. The user pool hashes it again and compares. A stolen code is useless without the verifier, which never travelled with it.

```python
import base64, hashlib, secrets

verifier = secrets.token_urlsafe(64)  # keep it until the code comes back
digest = hashlib.sha256(verifier.encode()).digest()
challenge = base64.urlsafe_b64encode(digest).decode().rstrip("=")

# authorize: ...&response_type=code&code_challenge={challenge}&code_challenge_method=S256
# token:     grant_type=authorization_code&code=...&code_verifier={verifier}
#            &client_id=...&redirect_uri=...
```

This is a sketch of the two requests. Cognito supports only the `S256` method, and the `redirect_uri` sent to the token endpoint must be the one used to get the code.

### Client credentials for machines

A nightly job or a partner's server has no user to sign in. It uses an app client **with a secret** and asks the token endpoint for `grant_type=client_credentials`. It receives an access token carrying **custom scopes** and nothing else: no ID token and no refresh token. In that token `sub` equals the app client ID, and there are no `username` or `cognito:groups` claims.

Machine-to-machine use is billed differently from monthly active users, so cache the token until it nears expiry instead of requesting one per call. There is also a `GetClientToken` API operation that does the same job without a domain.

## Federation through a user pool

**Federation** means users sign in with an account they already have. A user pool supports:

- social providers: Google, Facebook, Login with Amazon and Sign in with Apple;
- any **OIDC** provider;
- any **SAML 2.0** provider, the usual answer for corporate directories.

The user pool sits in the middle. Toward the external provider it is the relying party (service provider in SAML terms). Toward your app it is the identity provider. It reads the claims or the SAML assertion, creates a profile in the pool, and issues **its own tokens**. Your back end validates one kind of token however the user signed in, which is the point of federating here.

Do not confuse this with identity pool federation, which produces AWS credentials, not user pool tokens.

### Setting it up

You need a user pool domain, the provider added to the pool, and the provider assigned to the app client. On the provider's side you register your domain:

| Provider type | Address to register |
| --- | --- |
| SAML | `https://<domain>/saml2/idpresponse` |
| OIDC | `https://<domain>/oauth2/idpresponse` |

SAML also needs the pool's entity ID, `urn:amazon:cognito:sp:<user pool ID>`, and you give the pool the provider's metadata (a file or URL). OIDC needs a client ID, a client secret and scopes, including `openid`.

With the built-in authentication flows, federated users **cannot** sign in with `InitiateAuth` or `AdminInitiateAuth`; they go through the authorize or login endpoints. (With `CUSTOM_AUTH`, your triggers decide who gets tokens, federated or not, so they must handle that case.) Adding `identity_provider=<name>` to the authorize request skips the selection page and redirects straight to that provider. After sign-in, they can refresh tokens like anyone else.

### Attribute mapping

Providers name things differently: one sends `email`, another `emailaddress`. **Attribute mapping**, configured per provider, writes each provider claim into a user pool attribute. The rules that cause failures:

- Every attribute the pool **requires** must be mapped.
- A custom attribute must exist before you map to it, and must be **mutable**. If the provider sends a value for a mapped immutable attribute, sign-in fails.
- The attribute must be writable by the app client. If not, the value is silently not set.
- A mapped email is unverified unless you also map the provider's verification claim, such as `email_verified`.

Mapped values are updated at each sign-in when they change at the provider.

### What a federated user looks like

The username combines the provider name and the user's ID there, such as `MySAML_jane@example.com`, and the ID token has an `identities` claim. Cognito also creates a group per provider and adds those users to it. Someone who already has a local account would otherwise end up with a second profile. **Account linking** joins the federated identity to the existing profile, and a pre sign-up trigger is one place to do it.

SAML users are matched on `NameID`, which is case sensitive, so map it from a value that never changes, not an email address that might.

## How the exam asks about this

- *"A mobile or single-page app, no secret can be stored safely."* Authorization code with PKCE. A secret in the code or the implicit grant are the traps.
- *"A backend service calls an API with no user involved."* Client credentials with custom scopes. Creating a user for the service is wrong.
- *"Employees sign in with the corporate SAML directory and the app keeps one token format."* Add a SAML provider to the user pool.
- *"Federated sign-in fails with InitiateAuth."* Use the authorization server endpoints.
- *"Federated users cannot sign in since a custom attribute was mapped."* Check that it is mutable and that required attributes are mapped.
- *"Skip the provider chooser."* The `identity_provider` parameter.

## Recap

- A domain gives managed login and the OAuth endpoints.
- Authorization code is the default choice; add PKCE for public clients; client credentials for machines.
- The user pool turns social, OIDC and SAML sign-ins into its own tokens.
- Attribute mapping translates claims; mapped custom attributes must be mutable.
- Federated users sign in through the endpoints, not the sign-in API operations.

## Sources

- [User pool managed login](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-managed-login.html)
- [The redirect and authorization endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html)
- [The token endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/token-endpoint.html)
- [OAuth 2.0 grants](https://docs.aws.amazon.com/cognito/latest/developerguide/federation-endpoints-oauth-grants.html)
- [Using PKCE in authorization code grants](https://docs.aws.amazon.com/cognito/latest/developerguide/using-pkce-in-authorization-code.html)
- [Scopes, M2M, and resource servers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-define-resource-servers.html)
- [User pool sign-in with third party identity providers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-identity-federation.html)
- [Using social identity providers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-social-idp.html)
- [Using SAML identity providers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-saml-idp.html)
- [Using OIDC identity providers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-oidc-idp.html)
- [Mapping IdP attributes to profiles and tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-specifying-attribute-mapping.html)
