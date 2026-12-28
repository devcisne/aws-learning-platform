## What a signature proves

An AWS API request must tell AWS who sent it. It does this with a **signature** computed from your credentials, using **Signature Version 4** (SigV4). The secret access key is never sent. The client computes a value only a holder of the key could produce; AWS performs the same computation and compares.

Signing does three jobs:

- **Identity.** The signature ties the request to an access key, and so to a principal whose permissions can be checked.
- **Integrity.** Parts of the request are hashed into the signature. If they change in transit, the signatures differ and AWS rejects the request.
- **Replay protection.** In most cases a request must reach AWS within five minutes of the timestamp it carries.

If you use an AWS SDK or the CLI, this is done for you with the credentials the provider chain found. You write signing code only when there is no SDK for your language, or when you need complete control over how requests are sent. AWS recommends the SDKs, because the steps are easy to get subtly wrong.

## The steps

1. **Canonical request.** Put the request into one standard text form.
2. **Hash** it with SHA-256.
3. **String to sign.** Combine the algorithm, timestamp, credential scope and that hash.
4. **Signing key.** Derive it from the secret key.
5. **Signature.** HMAC the string to sign with the signing key, in lowercase hex.
6. **Attach** the signature to the request.

The canonical request is six parts separated by newlines:

```text
HTTPMethod
CanonicalURI
CanonicalQueryString
CanonicalHeaders
SignedHeaders
HashedPayload
```

Both sides must build exactly the same text, so the rules are strict. Query parameters are URI-encoded and sorted by name. Header names are lowercased and sorted, and values are trimmed, with runs of spaces collapsed to one. `host` and any `x-amz-*` headers you send must be signed (for `X-Amz-Security-Token`, see temporary credentials below), and so should `Content-Type` when present. Signing more headers protects more of the request, but leave out headers that proxies and load balancers rewrite. An empty body still has a hash: that of the empty string. Amazon S3 additionally requires the `x-amz-content-sha256` header.

Each canonical header ends with a newline, **including the last one**, and the template then adds its usual separator. That leaves a blank line before the list of signed headers. Here is a `GET` with no query string (hence the empty third line) and no body:

```text
GET
/amzn-s3-demo-bucket/test.txt

host:s3.amazonaws.com
x-amz-content-sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
x-amz-date:20261227T120000Z

host;x-amz-content-sha256;x-amz-date
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
```

## The string to sign

The canonical request is not signed as it stands. You hash it and put the hash into a second, short text of four lines, with no newline after the last one:

```text
AWS4-HMAC-SHA256
20261227T120000Z
20261227/us-east-1/s3/aws4_request
(hex SHA-256 hash of the canonical request)
```

The lines are the algorithm, the request's UTC timestamp, the **credential scope** and the hash. Because the hash covers the canonical request, and the signature covers this text, changing a signed header, a query parameter or the body changes what AWS computes. The date in the scope must match the date of the request's timestamp. Note that the access key ID is not part of the scope here; it is added only when the signature is attached, so AWS knows whose secret to use for the check.

## A key scoped to one day, Region and service

The secret key does not sign the request directly. It seeds a chain of HMAC operations:

```python
import hashlib
import hmac

def _hmac(key: bytes, data: str) -> bytes:
    return hmac.new(key, data.encode(), hashlib.sha256).digest()

def signing_key(secret_key: str, date: str, region: str, service: str) -> bytes:
    key = _hmac(("AWS4" + secret_key).encode(), date)  # date is YYYYMMDD
    key = _hmac(key, region)
    key = _hmac(key, service)
    return _hmac(key, "aws4_request")

def sign(key: bytes, string_to_sign: str) -> str:
    return _hmac(key, string_to_sign).hex()
```

The inputs are the same values as in the credential scope. A signature scoped to one Region or service is not accepted by another, and the date limits how long the derived key is usable, to at most seven days. This narrows what a captured signature or key is good for. It also means your signer must know the target Region and service.

A common mistake in hand-written signers is to use the output of one HMAC step as text, such as its hex form, in the next. Each step takes the raw bytes of the previous one; only the final signature is converted to lowercase hex.

**SigV4a** is a variant that uses asymmetric keys derived from the same secret, so one signature can be verified in more than one Region. It is needed for multi-Region requests such as S3 Multi-Region Access Points, and the SDKs and CLI switch to it automatically.

## Where the signature goes

**In the `Authorization` header**, the usual way:

```text
Authorization: AWS4-HMAC-SHA256
Credential=AKIAIOSFODNN7EXAMPLE/20261227/us-east-1/s3/aws4_request,
SignedHeaders=host;x-amz-content-sha256;x-amz-date,
Signature=fe5f80f7...
```

(Line breaks are for reading; the real header is one line.)

**In the query string**, so that the whole request is a URL:

```text
?X-Amz-Algorithm=AWS4-HMAC-SHA256
&X-Amz-Credential=...
&X-Amz-Date=20261227T120000Z
&X-Amz-Expires=3600
&X-Amz-SignedHeaders=host
&X-Amz-Signature=...
```

This is a **presigned URL**: whoever holds the link can make that request until it expires, without credentials of their own. Presigned URLs have their own topic.

## Signing with temporary credentials

Role sessions and other STS credentials are signed the same way, with the temporary access key ID and secret key. In addition the request must carry the **session token**, in the `X-Amz-Security-Token` header **or** query parameter, never both. AWS uses it to validate the temporary credentials. Services differ on whether the token is part of the signed canonical request or added afterwards, so follow the service's documentation.

Session token sizes are not fixed, so do not build in a maximum length.

## Calls that are not signed

`AssumeRoleWithWebIdentity` and `AssumeRoleWithSAML` take no AWS signature: the caller has no AWS credentials yet, and the token or assertion proves identity. That is how a client holding only an identity provider's token or assertion gets AWS credentials.

## Reading signing errors

| Symptom | Likely cause |
| --- | --- |
| `Missing Authentication Token` | The request was not signed |
| `SignatureDoesNotMatch` (403) | Canonical request, string or key differs |
| `Signature expired` | Timestamp too old |
| `Signature not yet current` | Timestamp in the future |
| Error naming the credential scope | Wrong date, Region, service or terminator |

For a mismatch, the service recalculates from what it received. Compare its canonical request and string to sign with yours. Typical causes are wrong sorting or encoding, a secret key that does not belong to the access key ID, or a proxy that altered a signed header. Testing the same credentials with the CLI separates a credential problem from a bug in your signer.

A correctly signed request can still be refused: authentication succeeds, and then authorization finds that the identity may not perform the action. That is a policy problem, and changing the signing code will not fix it.

## How the exam asks

- **"A language without an AWS SDK must call an AWS API."** Sign the request with SigV4.
- **Sending the secret key in a header.** Never. It only feeds the key derivation.
- **Temporary credentials rejected by custom code.** `X-Amz-Security-Token` is missing.
- **Failures on one host only.** Check the timestamp it signs with against the five-minute window.
- **A request signed for one Region sent to another.** The credential scope must match the request.
- **SDK users asked to add signing code.** Unnecessary; the SDK signs.
- **`AccessDenied` after successful authentication.** Fix permissions, not the signature.
- **A link for someone without AWS credentials.** A presigned URL, which is SigV4 in the query string.

## Recap

- SigV4 proves identity, protects integrity and limits replay, without sending the secret.
- Canonical request, hash, string to sign, derived key, signature.
- The key is scoped to a day, Region and service.
- The signature goes in the header or the query string.
- Temporary credentials add the session token.
- SDKs and the CLI do all of this.

## Sources

- [AWS Signature Version 4 for API requests](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv.html)
- [Create a signed AWS API request](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-create-signed-request.html)
- [Authentication methods](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-authentication-methods.html)
- [Troubleshoot Signature Version 4 signing](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-troubleshooting.html)
- [Use temporary credentials with AWS resources](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_use-resources.html)
- [Request temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_request.html)
