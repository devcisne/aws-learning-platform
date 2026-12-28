## Why upload in parts

A single `PUT` can upload an object of at most **5 GB** (the console accepts up to 160 GB). Well before that limit, one large request is fragile: a dropped connection near the end means starting over.

**Multipart upload** sends one object as a set of parts. AWS recommends it from about **100 MB**. Parts can be uploaded in parallel and in any order, a failed part is resent on its own, and you can start before you know the final size.

| Limit | Value |
|---|---|
| Part size | 5 MiB to 5 GiB (the last part may be smaller) |
| Parts per upload | 10,000, numbered 1 to 10,000 |
| Largest object | 48.8 TiB |

The part count matters for very large files: 10,000 parts of 5 MiB is only about 48.8 GiB, so bigger objects need bigger parts.

## The three steps

1. `CreateMultipartUpload` returns an **upload ID**. Set metadata and storage class here.
2. `UploadPart`, once per part, with the upload ID and a part number. Each response has an **ETag**.
3. `CompleteMultipartUpload`, with the list of part numbers and ETags. S3 joins the parts in ascending order and the object appears.

Keep your own list of numbers and ETags; AWS says not to build the completion request from a `ListParts` result. Reusing a part number overwrites that part. Part numbers may have gaps, except with checksums, where they must be consecutive from 1. Current SDKs apply a checksum by default, so number from 1 without gaps. The final ETag is not necessarily an MD5 of the file, so do not compare it with a local MD5.

A sketch of the calls, for a non-empty file:

```python
import math, os
import boto3

s3 = boto3.client("s3")
PART_SIZE = 100 * 1024 * 1024

def upload(path, bucket, key):
    # Larger parts for huge files, to stay within 10,000 parts
    part_size = max(PART_SIZE, math.ceil(os.path.getsize(path) / 10_000))
    upload_id = s3.create_multipart_upload(Bucket=bucket, Key=key)["UploadId"]
    try:
        parts = []
        with open(path, "rb") as f:
            number = 1
            while chunk := f.read(part_size):
                res = s3.upload_part(Bucket=bucket, Key=key, UploadId=upload_id,
                                     PartNumber=number, Body=chunk)
                parts.append({"PartNumber": number, "ETag": res["ETag"]})
                number += 1
        s3.complete_multipart_upload(Bucket=bucket, Key=key, UploadId=upload_id,
                                     MultipartUpload={"Parts": parts})
    except BaseException:
        # Parts are sent one at a time, so none is still in flight here.
        s3.abort_multipart_upload(Bucket=bucket, Key=key, UploadId=upload_id)
        raise
```

In real code, the SDK's transfer manager does the splitting, parallel uploads and retries for you. If a parallel upload of your own fails, wait for the other part requests to finish before you abort.

## Unfinished uploads

An upload **never expires**. Until you complete or abort it, S3 keeps the parts and bills for them, although no object is visible. If a part is still uploading when you abort, it can still succeed afterwards, so abort once all part requests have finished.

The `try` block above cannot help if the process is killed or the abort call itself fails. The backstop is a lifecycle rule with `AbortIncompleteMultipartUpload`, described in the previous lesson.

### Permissions and concurrency

Creating, uploading and completing need `s3:PutObject`; aborting needs `s3:AbortMultipartUpload`. With an SSE-KMS key, the caller also needs `kms:GenerateDataKey` and `kms:Decrypt`, because S3 must read the encrypted parts to assemble them.

Several uploads can target the same key at once. In a versioned bucket, the current version is the upload that was **started** most recently, not the one that finished last. To stop overwrites, complete with `If-None-Match: *`; after a 409 Conflict, the whole upload must be restarted.

## Downloading in parts

A `GET` with a `Range` header fetches only those bytes. Use it to read part of a file, to retry only a failed piece, or to download ranges in parallel over several connections for more throughput. For objects uploaded in parts, matching the original part boundaries works best.

```python
from concurrent.futures import ThreadPoolExecutor

CHUNK = 8 * 1024 * 1024

def download(bucket, key):  # the bucket has versioning enabled
    head = s3.head_object(Bucket=bucket, Key=key)
    size, version = head["ContentLength"], head["VersionId"]

    def fetch(start):
        end = min(start + CHUNK, size) - 1
        # Pin the version so an overwrite cannot mix two files
        return s3.get_object(Bucket=bucket, Key=key, VersionId=version,
                             Range=f"bytes={start}-{end}")["Body"].read()

    with ThreadPoolExecutor(max_workers=8) as pool:
        return b"".join(pool.map(fetch, range(0, size, CHUNK)))
```

The `s3` client is the one created above. Reading a specific version needs `s3:GetObjectVersion`, not only `s3:GetObject`. This keeps the whole object in memory; write ranges to a file for very large ones.

## Request rates and prefixes

S3 supports at least **3,500 PUT/COPY/POST/DELETE or 11,000 GET/HEAD requests per second per partitioned prefix**. A **prefix** is just the leading characters of a key. The slash is not special, so creating "folders" does not by itself add capacity.

S3 creates partitions as traffic grows, and that takes time. Meanwhile you may get **503 Slow Down**. The responses to that are:

- retry with **exponential backoff** (the SDKs do, with three attempts by default);
- ramp traffic up gradually;
- spread requests over many prefixes, for example by starting keys with a character from a hash of the name.

Date-ordered names such as `log-2026-01-01` concentrate new traffic on one prefix. A hex hash character in front spreads it over 16 stable ones. With SSE-KMS, the KMS request quota can also limit you.

## Latency and distance

| Problem | Fix |
|---|---|
| Same objects read again and again | cache with CloudFront or ElastiCache |
| Users far from the bucket | Transfer Acceleration |
| Compute in another Region | run it in the bucket's Region |
| Occasional slow request | short timeout and retry on a new connection |
| Single-digit millisecond latency | S3 Express One Zone |

**Transfer Acceleration** is a bucket setting that routes transfers through CloudFront edge locations over an optimized path, helping uploads as well as downloads across continents. You must enable it and use the `bucketname.s3-accelerate.amazonaws.com` endpoint. The bucket name must be DNS-compliant with no periods, and extra charges may apply.

**Express One Zone** is a separate kind of storage in a **directory bucket**, in one Availability Zone that you choose, so it trades zone resilience for speed. Caching choices are compared later, in the caching topics.

## How the exam asks

- *"Large uploads fail on unreliable networks."* Multipart upload.
- *"Speed up uploads from users around the world."* Transfer Acceleration.
- *"Download a large file faster, or read only its header."* Byte-range fetches.
- *"503 Slow Down under heavy load."* Backoff, and spread keys across prefixes.

The traps:

- Sending more than 5 GB in one `PUT`.
- Forgetting that abandoned parts are billed and invisible as objects.
- Thinking a new "folder" adds request capacity, or that one bucket has a single fixed rate.
- Choosing Transfer Acceleration for clients in the same Region, where distance is not the problem.
- Missing the KMS permissions for multipart uploads with SSE-KMS.

## Recap

- Multipart from about 100 MB; required above 5 GB in one object.
- Create, upload parts, complete; keep the ETags, and abort what you give up.
- Request rates scale per prefix and gradually; back off on 503.
- Byte ranges for parallel reads, Transfer Acceleration for distance, caches for repeats.

## Sources

- [Uploading and copying objects using multipart upload](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html)
- [Amazon S3 multipart upload limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html)
- [Uploading objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html)
- [How to prevent object overwrites with conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)
- [Best practices design patterns: optimizing Amazon S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html)
- [Performance guidelines for Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance-guidelines.html)
- [Performance design patterns for Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance-design-patterns.html)
- [Configuring fast, secure file transfers using Amazon S3 Transfer Acceleration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/transfer-acceleration.html)
