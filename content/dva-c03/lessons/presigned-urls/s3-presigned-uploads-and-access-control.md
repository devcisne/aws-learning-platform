## Uploading without credentials

A presigned URL can also be signed for `PUT`. The client then sends the file straight to S3, with no AWS credentials and no bytes passing through your application. The upload succeeds only if the **signer** is allowed to write that object.

The flow mirrors a download:

1. The client asks your application to upload something.
2. The application authorizes the user and **chooses the object key**.
3. It signs a `PUT` URL for that key with a short lifetime.
4. The client sends the file to the URL.

```python
import uuid
import boto3
from botocore.config import Config

s3 = boto3.client("s3", region_name="us-east-1",
                  config=Config(signature_version="s3v4"))

def upload_url(user_id):
    # A fresh key per request, so two uploads never collide.
    key = f"uploads/{user_id}/{uuid.uuid4()}"
    url = s3.generate_presigned_url(
        "put_object",
        Params={"Bucket": "amzn-s3-demo-bucket", "Key": key,
                "ContentType": "image/png"},
        ExpiresIn=300,
    )
    return key, url
```

The client must send the same content type that was signed:

```bash
curl -X PUT -T photo.png -H "Content-Type: image/png" "<presigned-url>"
```

A different or missing `Content-Type` changes the signed request, and S3 answers `SignatureDoesNotMatch`. The quotes around the URL matter in a shell, because it is full of `&` characters.

## Overwrites and concurrency

The key is fixed when you sign. If an object with that key already exists, the upload **replaces** it. A URL can also be used repeatedly until it expires, so the holder can upload again over their own file, including after your application has inspected the first version.

Ways to deal with this:

- **Generate a unique key for every upload**, as above, so users and retries never overwrite one another.
- **Enable S3 Versioning.** A second upload to the same key then creates a new version instead of destroying the old one. Record the version you processed if it matters.
- **Use a conditional write** when an upload must only succeed if no object with that key exists yet. S3 checks the condition as part of the write, which a separate "does it exist?" call before uploading cannot do: two clients could both see nothing and both write. The URL signed above is not conditional by itself, because the condition has to be part of the upload request. With presigned uploads, a unique key is the simpler protection.

The client's upload tells your application nothing by itself, since the request never touched it. If you need to react, S3 can notify a Lambda function when the object is created; S3 triggers are covered in the Lambda events topic.

## Treat the upload as untrusted

The URL settles **where** the client may write and what the signed request must look like. It says nothing about whether the content is what your application expected: a signed `image/png` header is a label the client sends, not a check on the bytes. A safe design therefore:

- signs only keys under a dedicated prefix such as `uploads/`;
- gives the signing role `s3:PutObject` on that prefix and nothing wider;
- validates each new object before anything else uses it, and keeps accepted files somewhere the upload URLs cannot write.

The last point matters because the URL stays usable until it expires. If you validate an object and later serve it from the same key, the holder can swap it in between.

## Integrity and size

To make sure the bytes that arrive are the bytes that were sent, the upload can carry a **checksum**. S3 computes its own and rejects the request if they differ. SigV4 presigned URLs support several algorithms, including CRC32, CRC32C, CRC-64/NVME and SHA-256, sent in the matching checksum header. Any `x-amz-` header the client will add must be included when you sign.

A single `PUT` uploads at most 5 GB. Larger objects need multipart upload, which you meet again in the S3 topic.

## Browser uploads and CORS

A web page served from your domain that calls `PUT` on an S3 URL is making a **cross-origin** request, and the browser blocks it unless the bucket says otherwise. This is the classic symptom: the same presigned URL works with `curl` and fails in the browser.

The fix is a **CORS configuration** on the bucket:

```json
[
  {
    "AllowedOrigins": ["https://app.example.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["x-amz-request-id"],
    "MaxAgeSeconds": 3000
  }
]
```

- `AllowedOrigins` and `AllowedMethods` must match the page's origin and the method.
- `AllowedHeaders` must cover the headers the browser asks to send in its preflight request.
- `ExposeHeaders` lists response headers that the page's JavaScript may read.
- `MaxAgeSeconds` lets the browser cache the preflight answer.

CORS **grants no permission**. It only tells the browser that the cross-origin call is allowed. Bucket policies and IAM still apply, so a correct CORS rule does not repair a missing `s3:PutObject`, and a public bucket is not needed for CORS.

## Who else can reach the bucket

Presigned URLs sit on top of the normal S3 access controls, so keep those tight.

**Block Public Access** overrides bucket policies and ACLs that would open data to the public, and new buckets have it on. Leave it on: a presigned request is signed by your principal, so it is an authenticated request and does not need the bucket to be public. The four settings can be applied to an account or a bucket, and S3 applies the most restrictive combination.

**Object Ownership** decides who owns uploaded objects. The default, *Bucket owner enforced*, disables ACLs: your account owns every object and policies alone control access. This removes an old trap, in which an object uploaded by another account belonged to that account and the bucket owner could not read it.

**Bucket policy or identity policy?** An identity policy on the signer's role is the natural place to grant your application its access. A bucket policy is where you grant another account access (an identity policy in that account must allow the request as well), or set rules that must hold for everyone. Two that come up often, both as explicit denies:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "TlsOnly",
    "Effect": "Deny",
    "Principal": "*",
    "Action": "s3:*",
    "Resource": [
      "arn:aws:s3:::amzn-s3-demo-bucket",
      "arn:aws:s3:::amzn-s3-demo-bucket/*"
    ],
    "Condition": { "Bool": { "aws:SecureTransport": "false" } }
  }]
}
```

The other requires encryption with AWS KMS: deny `s3:PutObject` when the request does not name a KMS key. With such a rule, a presigned upload has to carry the matching headers. Sign them and have the client send them:

- `x-amz-server-side-encryption: aws:kms`
- `x-amz-server-side-encryption-aws-kms-key-id`, naming the key

A browser upload must also list both in the CORS `AllowedHeaders`. The signer needs `kms:GenerateDataKey` on the key to upload and `kms:Decrypt` to download. Do not send encryption headers on `GET` or `HEAD` requests for these objects, because S3 answers `400 Bad Request`. Encryption choices belong to the encryption topic. IAM evaluation order is covered in the IAM policies topic.

## How the exam asks about this

"Users must upload large or many files; minimize load on the application servers; users have no AWS credentials." The answer is a presigned `PUT` URL produced by the backend. A variant adds a browser and an error mentioning cross-origin requests: add a CORS rule to the bucket.

The traps:

- **A public-write bucket policy** lets anyone write anything, and Block Public Access would reject it.
- **Uploading through API Gateway and Lambda** puts the bytes back on the path you were asked to remove.
- **CORS as a permission.** It is not one.
- **Reusing a predictable key**, so one user replaces another's file.
- **Checking for existence, then uploading.** Another writer can slip in between.

## Recap

- A `PUT` URL writes exactly the key you signed and replaces what is there.
- Match the signed headers, especially `Content-Type`.
- Unique keys, Versioning or conditional writes protect against overwrites.
- Browsers need bucket CORS; CORS grants nothing.
- Keep Block Public Access on and ACLs disabled; use explicit denies for rules that must always hold.

## Sources

- [Uploading objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)
- [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- [Uploading objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html)
- [Using CORS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html)
- [Elements of a CORS configuration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ManageCorsUsing.html)
- [Blocking public access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)
- [Controlling object ownership](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html)
- [Access control](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-management.html)
- [Bucket policy examples](https://docs.aws.amazon.com/AmazonS3/latest/userguide/example-bucket-policies.html)
- [KMS keys stored in AWS KMS (SSE-KMS)](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html)
- [Authentication methods](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-authentication-methods.html)
