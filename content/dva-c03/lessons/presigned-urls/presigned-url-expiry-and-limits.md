## Two clocks, and the earlier one wins

A presigned URL has a lifetime you choose when you sign it. It also depends on the credentials that signed it. It stops working at **whichever ends first**. Most "why did my link die early" questions are about the second clock.

The reason is that the URL has no identity of its own. S3 checks the signature against the signer's credentials when the request arrives. If those credentials have expired, or have been revoked, deleted or deactivated, there is nothing valid left to check against, whatever `X-Amz-Expires` says.

## The longest a URL can live

With SigV4 the maximum is **seven days** (604,800 seconds), because the signing key itself is valid for no longer than that. Where you create the URL can lower the limit:

| How it is created | Longest lifetime |
| --- | --- |
| S3 console | 12 hours |
| AWS CLI or SDKs | 7 days |

The credentials can lower it much further:

| Signing credentials | The URL also ends when |
| --- | --- |
| IAM user access keys | the key is deleted or deactivated |
| Assumed role session | the session ends (1 hour by default) |
| EC2 instance profile | the role credentials expire (about 6 hours at most) |
| Other temporary STS credentials | those credentials expire |

So a Lambda function or EC2 instance that asks for a seven-day URL while signing with its role gets a URL that ends when those role credentials expire, which on EC2 is about six hours at most. On Amazon ECS, task role credentials typically rotate every one to six hours, with the same effect. The request for seven days is accepted at signing time, because signing is local, and the link fails later.

To get a URL that really lasts days, sign with IAM user credentials, the only kind listed above that supports the full seven days. That means a long-term access key to store and protect, so treat it as a cost. Often the better design is to **keep URLs short and issue a fresh one on demand**: the user's link points at your application, which checks the user again and signs a new URL at that moment. This also lets you stop issuing links the instant a subscription ends.

Temporary credentials and how to request them are covered in the roles and temporary credentials topic.

## Working out when a link really dies

Take a service that assumes a role for one hour and keeps the credentials cached, then signs every link with `ExpiresIn=1800`.

| Signed at (into the session) | Asked for | URL works for |
| --- | --- | --- |
| 5 minutes | 30 minutes | 30 minutes |
| 45 minutes | 30 minutes | 15 minutes |
| 59 minutes | 30 minutes | 1 minute |

The code is the same in all three rows, which is why the bug looks random: links made early in the session are fine and links made late die quickly. The remedy is to sign with credentials that have enough time left for the lifetime you promise, refreshing them first when they do not. When you assume the role yourself, the response includes the credentials' expiration time, so you can compare it with the expiry you are about to request.

An SDK running on AWS refreshes role credentials for you, but that does not move the deadline of a URL already signed with the older ones.

## When expiry is checked

S3 checks the expiry **when the HTTP request arrives**, not throughout the transfer.

- A large download that starts just before the deadline runs to completion.
- If the connection drops and the client tries again after the deadline, the new request fails.

This matters for clients that resume or fetch a file in ranges, because each of those is a new request. Size the lifetime for the whole interaction, not only for the first click.

## Ending a URL early

There is no list of issued URLs to delete: S3 is not even told when one is created. You can still cut access in these ways:

- **Invalidate the signing credentials.** Deactivating the access key or revoking the credentials ends every URL signed with them, along with everything else that uses them.
- **Add an explicit `Deny`** that matches the requests, for example in the bucket policy. A `Deny` overrides the signer's `Allow`.

## Capping the lifetime with a bucket policy

The signer chooses the lifetime, which is a problem when many developers or services sign URLs. A bucket policy can enforce a ceiling on SigV4 URLs regardless of what they ask for. The condition key `s3:signatureAge` is the age of the signature in **milliseconds**:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "DenyOldSignatures",
    "Effect": "Deny",
    "Principal": "*",
    "Action": "s3:*",
    "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*",
    "Condition": {
      "NumericGreaterThan": { "s3:signatureAge": "600000" }
    }
  }]
}
```

A SigV4 presigned request on these objects whose signature is more than ten minutes old is denied, even if the URL claims to last a week. The S3 guide describes this key for SigV4 only, so do not rely on it for URLs in the older format (with `AWSAccessKeyId` and `Expires` parameters): configure every signer to use SigV4.

## Restricting where it can be used from

A bearer URL works from anywhere unless a policy says otherwise. A policy can tie requests to a network:

- `aws:SourceIp` for callers that reach the public S3 endpoint;
- `aws:SourceVpc` or `aws:SourceVpce` for requests that arrive through a VPC endpoint.

```json
{
  "Sid": "OnlyFromOffice",
  "Effect": "Deny",
  "Principal": "*",
  "Action": "s3:GetObject",
  "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/reports/*",
  "Condition": {
    "NotIpAddress": { "aws:SourceIp": "203.0.113.0/24" }
  }
}
```

This statement applies to every read of those objects, not only presigned ones, so check every legitimate reader first. In particular, `aws:SourceIp` is the key for the public endpoint. Traffic through a VPC endpoint has to be matched with `aws:SourceVpc` or `aws:SourceVpce`, so an IP-only rule like this one does not suit it.

You can put the same kind of restriction on the signing principal instead of the bucket. The S3 guide's version of that policy also adds `"BoolIfExists": {"aws:ViaAWSService": "false"}`, so that the deny does not apply to requests AWS services make on the principal's behalf.

## Knowing who used a URL

Requests made with a presigned URL can be recorded by CloudTrail S3 **data events** and by S3 server access logs. Data events are off by default and cost extra, so they have to be configured before you need them. In a CloudTrail record, a SigV4 presigned request has an authentication method of `QueryString` and carries `X-Amz-Expires`.

The logs name the **signer**, not the person who clicked. To tie a use back to an application user, record each issuance yourself (user, bucket, key, operation, expiry) and, where the link matters, sign with a separate role session per issuance so that the session ARN in the log is unique. The signed URL is itself a secret: keep it, and any temporary token in it, out of your own logs.

S3 server access logs record the request address, which can contain credential information and a temporary security token. Restrict and encrypt the log destination, and redact query values before sharing records. These logs are also delivered on a best-effort basis, sometimes late, so a missing record does not prove that no request happened.

## Errors you should recognize

Check the simplest cause first: a URL used after its expiry time is refused, whatever the signer's permissions are.

| Symptom | Likely cause |
| --- | --- |
| `ExpiredToken` | the signing credentials are no longer valid |
| `403 Forbidden` | signer lacks the permission, or a `Deny` matches |
| `SignatureDoesNotMatch` | the request differs from what was signed |

For a signature mismatch, check that the method, headers and query string match what was signed, that the client did not alter the URL, that you signed for the bucket's Region, that the machine's clock is synchronized, and that no proxy is rewriting headers.

## How the exam asks about this

A typical stem: a function or instance creates URLs with a long expiry, and users report failures after an hour or a few hours. The cause is that the URL cannot outlive the role credentials. The fix depends on the constraint: issue short-lived URLs on demand when security matters, or sign with longer-lived credentials when one link must survive for days.

Another: "no presigned URL may be usable for more than N minutes, whatever the developers request". That is a bucket policy with `s3:signatureAge`, not a code convention.

The traps:

- **Raising `ExpiresIn`** does nothing when the credentials end first.
- **Asking for more than seven days** is not possible with SigV4.
- **Expecting a long download to be cut off** at expiry. Only new requests are refused.
- **Expecting CloudTrail to show who clicked**, or to show anything without data events.

## Recap

- Effective lifetime is the shorter of the URL's expiry and the signer's credentials.
- Seven days maximum with SigV4; 12 hours from the console.
- Expiry is checked at the start of each request.
- `s3:signatureAge` caps the age of SigV4 URLs; network condition keys restrict origin.
- Logs identify the signer; correlate with your own issuance records.

## Sources

- [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- [Sharing objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ShareObjectPreSignedURL.html)
- [Authentication methods](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-authentication-methods.html)
