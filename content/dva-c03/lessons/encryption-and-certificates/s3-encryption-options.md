## Where the encryption happens

Encryption **at rest** protects stored data; encryption **in transit** protects it on the network. For data at rest in Amazon S3, the first question is who encrypts.

- **Server-side**: S3 receives the object, encrypts it before writing to disk, and decrypts it when an authorized caller downloads it. Your code reads and writes plain objects.
- **Client-side**: you encrypt before uploading. S3 stores bytes it cannot read and does not know are encrypted. The **Amazon S3 Encryption Client** wraps `PutObject` and `GetObject` and uses a unique data key for each object. You can layer it with server-side encryption.

Pick client-side when the requirement is that AWS must never see plaintext. Otherwise server-side is less work.

## The server-side options

Every bucket encrypts new objects by default. The options differ in who manages the keys and how many layers there are. An object uses only one of them.

| Option | Keys | Choose it for |
| --- | --- | --- |
| SSE-S3 | S3 manages them | Encryption with no key work or extra fee |
| SSE-KMS | A KMS key | Key control and audit |
| DSSE-KMS | A KMS key plus an S3 key | Two layers for compliance |
| SSE-C | You send the key | Keys held outside AWS |

**SSE-S3** is the default. Each object gets a unique key, which is itself encrypted by a key that S3 rotates. There is nothing to permit or manage.

**SSE-KMS** uses envelope encryption: S3 asks KMS for a data key, encrypts the object with it, discards the plaintext key and stores the encrypted key with the object. On download it asks KMS to decrypt that key. The KMS key must be a **symmetric** key in the **same Region** as the bucket. If you ask for SSE-KMS without naming a key, S3 uses the AWS managed key `aws/s3`.

**DSSE-KMS** applies two independent AES-256 layers, one with a KMS data key and one with an S3 managed key. It costs more and adds some latency, and it cannot use S3 Bucket Keys.

**SSE-C** has S3 do the encryption with a key you supply on **every** request. S3 does not store it, so losing it means losing the object. Requests must use HTTPS. New general purpose buckets, and existing buckets in accounts that had no SSE-C objects, block SSE-C writes until you enable it with `PutBucketEncryption`; blocked requests get a 403.

Server-side encryption covers object data, not object metadata.

## Asking for SSE-KMS

You can set it per request:

```bash
aws s3api put-object --bucket amzn-s3-demo-bucket --key report.csv \
  --body report.csv --server-side-encryption aws:kms \
  --ssekms-key-id arn:aws:kms:us-west-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab
```

Or set the **bucket's default encryption** so uploads need no headers. Changing the default affects only **new** objects. To convert existing ones, copy them, for example at scale with **S3 Batch Operations**.

Do not send encryption headers on `GET` or `HEAD` for SSE-KMS objects; S3 answers `400`. Requests for KMS-encrypted objects must use TLS and be signed.

## Two sets of permissions

SSE-KMS adds a second authorization check. Permission on the object is not enough.

| Action | KMS permission needed |
| --- | --- |
| `PutObject` | `kms:GenerateDataKey` |
| `GetObject` | `kms:Decrypt` |
| Multipart upload | Both |

A common failure is a role that has `s3:GetObject` and still gets access denied: it lacks `kms:Decrypt`, or the key policy does not let it have it.

**Across accounts**, `aws/s3` does not work: AWS managed keys cannot be shared. Use a customer managed key whose key policy allows the other account, and give the caller an IAM policy for the key as well as the S3 access. Name the key by its full ARN. An alias is resolved in the **requester's** account, which can encrypt data with a key the bucket owner does not control.

One exception to remember: a bucket that receives **server access logs** must use SSE-S3, or you may not be able to read the logs.

## Bucket Keys

Without a Bucket Key, SSE-KMS calls KMS for every request on an encrypted object. At millions of objects that means cost and request quota. An **S3 Bucket Key** is a short-lived bucket-level key that S3 gets from KMS and uses to create data keys for objects. It can cut KMS request costs by up to 99 percent and needs no client changes.

It has side effects:

- Only objects written afterwards use it; copy older objects to apply it.
- The encryption context changes. Without a Bucket Key it is the **object ARN**; with one it is the **bucket ARN**. A key or IAM policy that requires the object ARN stops working.
- S3 fetches a bucket-level key at least once for each **requester**, so each requester's access to the KMS key is still checked and logged. A different role, account or session policy makes a different requester; a different session name alone does not.
- When the **same** requester reuses a cached Bucket Key, KMS is not called, so the key policy is not evaluated for that use. Conditions that depend on session tags, source identity, network or time belong in S3 policies.
- CloudTrail shows fewer KMS events.

## Requiring encryption

A bucket policy can refuse uploads that do not ask for what you want. This one requires one specific KMS key:

```json
{
  "Effect": "Deny",
  "Principal": "*",
  "Action": "s3:PutObject",
  "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*",
  "Condition": {
    "StringNotEquals": {
      "s3:x-amz-server-side-encryption-aws-kms-key-id":
        "arn:aws:kms:us-west-2:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
    }
  }
}
```

As the IAM conditions lesson explains, a negated operator also matches when the key is absent, so uploads with no key header are refused even if the bucket's default encryption would have handled them. Clients must send the headers, and so must any AWS service that delivers objects there. The key header must also carry that exact **key ARN**: the condition compares strings, so a bare key ID or an alias does not match and the upload is denied. Simpler variants test `s3:x-amz-server-side-encryption` for `AES256`, `aws:kms` or `aws:kms:dsse`.

## In transit

S3 accepts both HTTP and HTTPS, so HTTPS has to be **enforced**. It supports TLS 1.2 and 1.3, and current SDKs and the CLI negotiate TLS 1.3 by default.

Use a `Deny` when `aws:SecureTransport` is `false`, shown in the IAM conditions lesson, on both the bucket ARN and its objects. That checks only that TLS was used. To also require a **version**, keep that statement and **add** a second `Deny` that tests `s3:TlsVersion`:

```json
"Condition": { "NumericLessThan": { "s3:TlsVersion": "1.3" } }
```

Do not swap one for the other. A plain HTTP request has no TLS version, and a `NumericLessThan` condition does not match a missing key, so the version statement alone should not be relied on to block HTTP. Keep them as separate statements, because two condition keys in one block must both match. Older clients will fail once the version is enforced. CloudTrail and server access logs record the TLS version used, so you can check before enforcing.

## How the exam asks about this

The stem names a requirement about keys, and the option that meets it with the least work usually wins.

- *Encrypt at rest, nothing else stated.* SSE-S3, already on.
- *Audit key use, control who decrypts, or disable the key.* SSE-KMS with a customer managed key.
- *The company keeps keys itself but wants S3 to encrypt.* SSE-C. If AWS must never see plaintext, client-side.
- *Too many KMS requests or high KMS cost.* S3 Bucket Key, not a different algorithm.
- *Access denied on an object the role may read.* Missing `kms:Decrypt`.
- *Cross-account with SSE-KMS.* Customer managed key, not `aws/s3`.
- *Enforce HTTPS.* Deny on `aws:SecureTransport`; default encryption only covers data at rest.
- *Trap: changing default encryption re-encrypts the bucket.* It does not.

## Recap

- SSE-S3 is the default; SSE-KMS adds control; DSSE-KMS adds a layer; SSE-C uses your key per request.
- Client-side encryption hides data from AWS.
- SSE-KMS needs S3 and KMS permissions.
- Bucket Keys cut KMS calls and change the context to the bucket ARN.
- Enforce upload encryption and TLS with bucket policy denies.

## Sources

- [Protecting data with encryption](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingEncryption.html)
- [Protecting data with server-side encryption](https://docs.aws.amazon.com/AmazonS3/latest/userguide/serv-side-encryption.html)
- [Setting default server-side encryption behavior](https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-encryption.html)
- [Using SSE-S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingServerSideEncryption.html)
- [Using SSE-KMS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html)
- [Specifying SSE-KMS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/specifying-kms-encryption.html)
- [Using Amazon S3 Bucket Keys](https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-key.html)
- [Using DSSE-KMS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingDSSEncryption.html)
- [Using SSE-C](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ServerSideEncryptionCustomerKeys.html)
- [Protecting data by using client-side encryption](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingClientSideEncryption.html)
- [Protecting data in transit with encryption](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingEncryptionInTransit.html)
- [Condition operators](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition_operators.html)
