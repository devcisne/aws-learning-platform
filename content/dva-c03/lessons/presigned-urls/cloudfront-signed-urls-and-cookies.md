## Private content through a CDN

An S3 presigned URL sends the viewer straight to the bucket. When content is delivered through **Amazon CloudFront**, you want viewers to get it from CloudFront and still have to prove they are allowed. CloudFront has its own mechanism for that, with two forms: **signed URLs** and **signed cookies**.

They look similar to S3 presigned URLs and work differently:

| | S3 presigned URL | CloudFront signed URL or cookie |
| --- | --- | --- |
| Signed with | AWS credentials | a private key of your own |
| Checked by | S3, as the signer's principal | CloudFront, with the public key |
| Served from | the bucket | CloudFront |

Because CloudFront verifies a key pair signature, the IAM role of your application plays no part in whether the link works.

## Signers and key groups

To sign, you create a key pair (RSA 2048 or ECDSA 256, in PEM format). Your application keeps the **private key** and signs with it. You upload the **public key** to CloudFront and place it in a **key group**, then name that key group as a trusted signer on the distribution.

AWS recommends **trusted key groups** over the older alternative, a CloudFront key pair belonging to an AWS account. The older one has to be managed with the account root user through the console. Key groups are managed with the CloudFront API, can be controlled with IAM permissions and automated.

The private key is as powerful as the content it protects: anyone who has it can mint valid links. Store it as a secret; secret storage services are covered in a later topic.

## Signers belong to cache behaviors

You do not turn signing on for a whole distribution. You add the signer to a **cache behavior**, the rule that applies to a path pattern. Files matching that behavior require a signature; files matched by other behaviors stay open.

Order matters. CloudFront uses the **first behavior that matches** the path. If an open behavior matches `/members/video.mp4` before your restricted one does, the file is served without a signature. Once a signer is added, unsigned requests for those files are rejected, so have your application ready to sign before adding it.

One exception to know: CloudFront does not require a signature on `OPTIONS` requests, so that browser CORS preflights succeed. If your application does not use CORS, restrict the allowed methods to `GET` and `HEAD`, and never let the origin return protected content to `OPTIONS`.

## Closing the side door to the origin

Signing protects the path through CloudFront. If the S3 object can also be fetched with an S3 address, a viewer can skip CloudFront and your signature check with it. Restricting the origin is optional for signed URLs, and strongly advisable.

For an S3 origin, use **origin access control (OAC)**. CloudFront then signs its own requests to S3, the bucket stays private, and the bucket policy allows only the CloudFront service principal, on behalf of one distribution:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "cloudfront.amazonaws.com" },
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*",
    "Condition": {
      "StringEquals": {
        "AWS:SourceArn": "arn:aws:cloudfront::111122223333:distribution/<id>"
      }
    }
  }]
}
```

Then remove any other permission that lets people read those objects through S3 directly.

- OAC replaces the legacy **origin access identity (OAI)**. OAC supports SSE-KMS, `PUT` and `DELETE` requests to S3, and buckets in all Regions, which OAI does not do without workarounds, if at all.
- With SSE-KMS objects, the **KMS key policy** must also let CloudFront use the key. The bucket policy alone is not enough.
- A bucket set up as an **S3 website endpoint** counts as a custom origin, so OAC cannot be used with it.
- For other custom origins, such as a load balancer or your own web server, have CloudFront add a **secret custom header** and make the origin reject requests without it. Use HTTPS on both legs and rotate the header value.

The two controls answer different questions. Signed URLs and cookies decide **which viewers** may use CloudFront. OAC decides that **only your distribution** may read the bucket. Private paid content normally needs both.

## Canned and custom policies

Every signed URL or cookie is based on a small JSON **policy** that is signed with the private key. CloudFront compares the signature with the request, so a viewer cannot edit the expiry or the path. If the URL needs query parameters of your own, add them before signing: a query string appended afterwards gets `403`.

| Capability | Canned | Custom |
| --- | --- | --- |
| End date and time | Yes | Yes |
| Start date and time | No | Optional |
| Viewer IP address or range | No | Optional |
| Wildcards, to cover many files | No | Yes |

A **canned policy** is the simple case: one file, valid until a time. The policy is not sent in the URL, which keeps the URL shorter. A **custom policy** travels base64-encoded in the URL and adds the options:

```json
{
  "Statement": [{
    "Resource": "https://d111111abcdef8.cloudfront.net/training/*",
    "Condition": {
      "IpAddress": { "AWS:SourceIp": "192.0.2.0/24" },
      "DateGreaterThan": { "AWS:EpochTime": 1767290400 },
      "DateLessThan": { "AWS:EpochTime": 1767376800 }
    }
  }]
}
```

Details worth knowing:

- `DateLessThan` is **required**; there is no permanent access.
- A policy has exactly one statement and one `Resource`.
- Always set `Resource`. If you leave it out, the signature covers every file in any distribution that uses that key pair.
- `IpAddress` takes one address or one range, IPv4 only. If you use it, do not enable IPv6 on the distribution.

Unlike an S3 presigned URL, a CloudFront signed URL is not capped at seven days. Lifetimes of minutes suit on-demand downloads; long-lived links, even years, are possible for known recipients. Expiry is checked when each request arrives, so a download in progress finishes, but a retry or a later range request fails.

## Signed URL or signed cookie?

Both give the same control. Choose by how the client fetches content.

**Signed URLs** fit when:

- you are restricting **individual files**, such as an installer;
- the client **does not support cookies**, such as a custom HTTP client.

**Signed cookies** fit when:

- one grant must cover **many files**, such as all the segments of an HLS video or a whole members' area;
- you **do not want to change your existing URLs**.

With cookies, your application authenticates the user and replies with `Set-Cookie` headers. It takes three: the signature, the key pair ID, and either `CloudFront-Expires` (canned) or `CloudFront-Policy` (custom). The default hash algorithm is SHA-1. If you sign with SHA-256, you must say so with a fourth value, `CloudFront-Hash-Algorithm` (for a signed URL, the `Hash-Algorithm` query parameter).

```text
Set-Cookie: CloudFront-Policy=<base64-policy>; Domain=example.org; Path=/; Secure; HttpOnly
Set-Cookie: CloudFront-Signature=<signature>; Domain=example.org; Path=/; Secure; HttpOnly
Set-Cookie: CloudFront-Key-Pair-Id=K2JCJMDEHXQW5F; Domain=example.org; Path=/; Secure; HttpOnly
Set-Cookie: CloudFront-Hash-Algorithm=SHA256; Domain=example.org; Path=/; Secure; HttpOnly
```

Keep cookies narrow: the most precise `Domain` you can, `Secure`, a short expiry in the policy, and ideally no `Expires` or `Max-Age` attribute, so the browser drops them when it closes.

If a viewer presents both, the **signed URL takes precedence** and the cookies are ignored for that request. A URL that already uses query parameters named `Expires`, `Policy`, `Signature`, `Key-Pair-Id` or `Hash-Algorithm` cannot use either mechanism until they are renamed.

## Rotating keys without breaking links

Removing a public key breaks everything signed with its private key. Rotate in this order:

1. Add the new public key to a key group (add the group as a signer if it is new). Keep the old one.
2. Switch the application to sign with the new private key.
3. Wait until everything signed with the old key has expired.
4. Remove the old public key.

## How the exam asks about this

The clue is CloudFront in the stem, plus paying or signed-in users. Then read for the unit of access: **one file** or a cookie-less client points to signed URLs; **many files** or unchanged URLs point to signed cookies. A start time or an IP restriction points to a custom policy.

The traps:

- **S3 presigned URLs** bypass CloudFront and its caching.
- **Canned policy** when the requirement includes a start time, IP range or wildcard.
- **IAM access keys** as the CloudFront signing key.
- **Removing the old key first** during rotation.
- **Signing URLs but leaving the bucket readable**, so the signature can be bypassed. OAC is the fix.

## Recap

- CloudFront signs with your private key and verifies with a public key in a trusted key group.
- Signers attach to cache behaviors; first matching path wins.
- OAC plus a bucket policy keeps viewers from going around CloudFront.
- Canned: one file, end time. Custom: start time, IP, wildcards.
- URLs for single files or no cookies; cookies for many files or unchanged URLs.
- Rotate by adding first and removing after old signatures expire.

## Sources

- [Serve private content with signed URLs and signed cookies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/PrivateContent.html)
- [Restrict access to files](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-overview.html)
- [Restrict access to an Amazon S3 origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html)
- [Specify signers](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-trusted-signers.html)
- [Decide to use signed URLs or signed cookies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-choosing-signed-urls-cookies.html)
- [Use signed URLs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-urls.html)
- [Create a signed URL using a custom policy](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-creating-signed-url-custom-policy.html)
- [Use signed cookies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-cookies.html)
- [Set signed cookies using a canned policy](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-setting-signed-cookie-canned-policy.html)
