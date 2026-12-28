## Objects, keys and what "consistent" means

Amazon S3 stores **objects** in **buckets**. An object is the data plus metadata that describes it, and its **key** is its unique name inside the bucket. There is no real folder tree in a general purpose bucket: `backup/sample1.jpg` is simply a key that contains a slash.

S3 gives **strong read-after-write consistency** for PUT and DELETE requests on objects, in all Regions. Once a write has been acknowledged, any read or list that starts afterwards sees it:

- a new object shows up immediately in a listing;
- an overwritten object returns the new data;
- a deleted object is no longer returned or listed.

Reading tags, ACLs and metadata (a `HEAD` request) is strongly consistent too. So you do not need to sleep and retry after your own upload before reading it back.

Two things are **not** covered by that promise:

- **Bucket configurations are eventually consistent.** A deleted bucket may still appear in a list for a while. After you enable versioning for the first time, AWS recommends waiting 15 minutes before writing or deleting objects, because requests can fail intermittently while the change spreads.
- **Nothing spans several keys.** A single-key update is atomic, so a reader gets the old object or the new one and never a mixture. You cannot make the update of one key depend on another, or change two together.

## Concurrent writers

Strong consistency says readers see completed writes. It does not stop two writers from overwriting each other. S3 does not lock an object while you work on it: when two PUT requests hit the same key at the same time, **the last writer wins**. The one with the latest timestamp is kept, and because of network delays you cannot predict it from the order in which your clients sent or heard back. To learn the outcome, read the key after both writes are acknowledged.

This matters for any read, modify, write cycle. Two workers read `report.json`, each adds a line, each writes it back, and one line is gone. No error is raised.

## Conditional writes

A **conditional write** puts a precondition on the request, and S3 refuses the write if it does not hold. It works with `PutObject`, `CopyObject` and `CompleteMultipartUpload`.

| Header | Write succeeds only if | Use for |
|---|---|---|
| `If-None-Match: *` | no object has this key | create once, never overwrite |
| `If-Match: <ETag>` | the object still has this ETag | update only what you read |

The **ETag** is a string that changes when the content changes. `If-Match` is therefore optimistic locking: read the object, keep its ETag, and write back only if nobody else has changed it. It needs `s3:GetObject` as well as `s3:PutObject`.

```bash
# Fails with 412 if the key already exists
aws s3api put-object --bucket example-bucket --key jobs/42/claim \
  --body claim.txt --if-none-match "*"
```

The failures mean different things:

- **412 Precondition Failed**: the condition is false. Someone else created or changed the object.
- **409 Conflict**: a competing request got in the way, for example a delete that finished first. A `PutObject` can be retried; a multipart upload has to be started again from the beginning.
- **404 Not Found** (with `If-Match`): the object is gone, so there is nothing to match.

A correct update loop re-reads on conflict and does not just resend the old data:

```python
import json, random, time
import boto3
from botocore.exceptions import ClientError

s3 = boto3.client("s3")

def add_tag(bucket, key, tag, attempts=5):
    for attempt in range(attempts):
        obj = s3.get_object(Bucket=bucket, Key=key)
        doc = json.loads(obj["Body"].read())
        if tag in doc["tags"]:
            return  # also covers an earlier try that succeeded without us hearing
        doc["tags"].append(tag)
        try:
            s3.put_object(Bucket=bucket, Key=key, Body=json.dumps(doc),
                          IfMatch=obj["ETag"])
            return
        except ClientError as err:
            if err.response["ResponseMetadata"]["HTTPStatusCode"] not in (409, 412):
                raise
            time.sleep(random.uniform(0, 0.1 * 2 ** attempt))
    raise RuntimeError("too much contention")
```

Conditional writes only see **finished** objects. A multipart upload still in progress does not count, so another client can create the key meanwhile, and the conditional completion then fails. A bucket owner can also **require** conditional writes with a bucket policy.

## Versioning

**S3 Versioning** keeps every version of an object, so you can recover from an accidental delete or overwrite. It is set on the bucket and applies to all objects in it. A bucket is in one of three states:

| State | Meaning |
|---|---|
| Unversioned (default) | one object per key |
| Enabled | every write adds a new version |
| Suspended | stops accumulating new versions |

Suspending does not make uploads harmless. In a suspended bucket, a PUT to an existing key overwrites the object that has the version ID `null`, if there is one; versions with real IDs are kept.

Once enabled, a bucket **can never go back to unversioned**; it can only be suspended. Objects that existed before have the version ID `null` and stay unchanged. Existing versions are also kept when you suspend.

In an enabled bucket, a PUT creates a new **current version** and the previous one becomes **noncurrent**. Simultaneous writes are all stored. Changing only an object's tags does not create a version. Every version is a complete object and is billed as one: three versions of a 1 GB file are 3 GB, not a base plus differences.

### Deleting and restoring

What a delete does depends on whether it names a version:

- **Without a version ID**, nothing is removed. S3 adds a **delete marker**, which becomes the current version. A normal `GET` returns 404 with the header `x-amz-delete-marker: true`, and `ListObjectsV2` leaves the key out. Older versions remain.
- **With a version ID**, that version is permanently removed and no marker is added. This cannot be undone.

To bring back a deleted object, permanently delete the delete marker, so the version under it becomes current again. To roll back an overwrite, copy the old version onto the same key: it becomes the new current version and the history is preserved. `ListObjectVersions` shows all versions and markers. Asking for a delete marker by its version ID returns 405.

For extra protection, **MFA delete** requires two forms of authentication from the bucket owner to delete a version or change the versioning state.

In a suspended bucket, a delete still creates a delete marker. When a lifecycle expiration makes one there, it has the version ID `null` and replaces any version that had that ID; versions with real IDs survive.

## Object Lock: when recovery is not enough

Versioning still lets an authorized caller delete a version for good. **S3 Object Lock** adds write-once-read-many protection to individual object versions, and it requires versioning.

- **Governance mode**: most users cannot delete or overwrite the version, but those with `s3:BypassGovernanceRetention` can, if the request also sends `x-amz-bypass-governance-retention:true` (the console does so by default).
- **Compliance mode**: nobody can, not even the root user, and the retention period cannot be shortened.
- **Legal hold**: the same protection with no end date, until someone removes it.

The lock protects the version, not the key. A new PUT still creates a newer version, and a plain delete still adds a marker on top; the locked version stays underneath.

## How the exam asks

- *"Two processes update the same object and changes are lost."* A conditional write with `If-Match` and the ETag.
- *"Never overwrite an existing file, without adding a database."* `If-None-Match: *`.
- *"Recover files that users delete or overwrite by mistake."* Versioning.
- *"No one, including administrators, may delete records for a set period."* Object Lock in compliance mode.

The traps:

- Believing S3 is eventually consistent for new or overwritten objects, and adding delays or a tracking table to work around it.
- Believing versioning prevents concurrent writers from overwriting each other. It keeps both, but one still becomes current.
- Expecting a delete in a versioned bucket to free storage. It adds a marker and keeps the data.
- Expecting to turn versioning off again. You can only suspend it.
- Choosing governance mode when not even privileged users may delete.

## Recap

- Reads after writes are strongly consistent; bucket configuration changes are not.
- Same-key races are last-writer-wins unless you use `If-Match` or `If-None-Match`.
- A delete without a version ID adds a marker; with a version ID it is permanent.
- Each version is billed as a full object.
- Object Lock protects versions from deletion; compliance mode has no override.

## Sources

- [What is Amazon S3?](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html)
- [How to prevent object overwrites with conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)
- [Retaining multiple versions of objects with S3 Versioning](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html)
- [How S3 Versioning works](https://docs.aws.amazon.com/AmazonS3/latest/userguide/versioning-workflows.html)
- [Working with delete markers](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeleteMarker.html)
- [Deleting object versions from a versioning-enabled bucket](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html)
- [Expiring objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html)
- [Lifecycle configuration elements](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html)
- [Uploading objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html)
- [Locking objects with Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html)
