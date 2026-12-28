## Let S3 do the housekeeping

Most data cools down: it is read often at first, rarely later, and eventually not at all. **S3 Lifecycle** applies that timeline for you, with no code or scheduled job. A bucket has one lifecycle configuration holding up to 1,000 rules, and each rule has:

- an ID and a status, `Enabled` or `Disabled`;
- a **filter** choosing the objects;
- one or more **actions**.

There are two basic kinds of action: **transition** (move to another storage class) and **expiration** (delete). Rules apply to **existing objects too**. Add "expire after 30 days" to an old bucket and everything older than that is queued for removal.

## Filters

A rule can select objects by **key prefix**, **object tags**, **object size**, or a combination, which is a logical AND. A filter holds at most one prefix, so two unrelated prefixes need two rules. An empty filter means the whole bucket. Tags must match key and value exactly, and an object may carry extra tags and still match.

The size filters, `ObjectSizeGreaterThan` and `ObjectSizeLessThan`, are in bytes and exclude the boundary value.

## Timing

`Days` in a transition or expiration counts from when the object was created (its last modification), rounded up to the next midnight UTC. You can use a fixed `Date` instead, but not both in one rule. A date rule is not one-off: after the date passes it keeps applying to new objects until you disable or remove it.

Actions are **asynchronous**. An object can outlive its date, but billing follows the date: once an object is eligible to expire you stop paying for its storage. (Transitions to Intelligent-Tiering are billed from when they actually happen.) Do not use lifecycle where code needs an object gone at an exact moment.

## Transitions only go downwards

Lifecycle transitions follow a waterfall towards colder classes:

- Standard can move to any of the colder classes.
- Standard-IA to Intelligent-Tiering, One Zone-IA or any Glacier class.
- One Zone-IA to Flexible Retrieval or Deep Archive only.
- Glacier Instant Retrieval to Flexible Retrieval or Deep Archive.
- Flexible Retrieval to Deep Archive only.

Intelligent-Tiering objects can be transitioned too, and where to depends on the access tier they are in:

| Intelligent-Tiering tier | Can transition to |
|---|---|
| Frequent or Infrequent Access | One Zone-IA or any Glacier class |
| Archive Instant Access | any Glacier class |
| Archive Access | Flexible Retrieval, Deep Archive |
| Deep Archive Access | Deep Archive |

A lifecycle rule never brings an object back to Standard. To do that for an archived object, restore it and copy it.

Two cost rules shape the design:

- **Objects under 128 KB are not transitioned by default**, because the per-object request charge can exceed the saving. A size filter that names a smaller size overrides this.
- **A single rule cannot move an object on before its current class's minimum duration has passed.** After moving to Glacier Instant Retrieval at day 4, the move to Deep Archive cannot be earlier than day 94.

## Expiration and versioning

What "expire" does depends on the bucket's versioning state.

| Bucket | `Expiration` on the current object |
|---|---|
| Unversioned | permanently deleted |
| Versioning enabled | a delete marker is added |
| Versioning suspended | a delete marker with ID `null` replaces any `null` version |

This is the classic surprise. In a versioning-enabled bucket, `Expiration` **frees no storage**: the data becomes a noncurrent version and stays, and you keep paying for it. It acts only on current versions. Old versions need their own actions:

- `NoncurrentVersionTransition` moves noncurrent versions to a colder class.
- `NoncurrentVersionExpiration` permanently deletes them.

Their clock, `NoncurrentDays`, starts when the version is **replaced**, not when it was created. `NewerNoncurrentVersions` (1 to 100) keeps that many of the newest noncurrent versions; a version must exceed both limits before the action applies, and the rule then needs a `Filter` element.

Removing all noncurrent versions of a deleted object leaves a lone delete marker, called an **expired object delete marker**. `ExpiredObjectDeleteMarker: true` cleans these up. It cannot be in the same rule as an `Expiration` with `Days`, which already removes such markers once they are old enough.

## Incomplete multipart uploads

A large upload done in parts that is never completed leaves its parts in the bucket, billed, and they are not objects, so expiration ignores them. The only lifecycle action that removes them is `AbortIncompleteMultipartUpload` (your own code can also call `AbortMultipartUpload`). The lifecycle action never touches completed objects. Neither this action nor `ExpiredObjectDeleteMarker` can be used in a rule that filters by tag.

## A complete configuration

```json
{
  "Rules": [
    {
      "ID": "age-out-logs",
      "Status": "Enabled",
      "Filter": { "Prefix": "logs/" },
      "Transitions": [
        { "Days": 30, "StorageClass": "STANDARD_IA" },
        { "Days": 90, "StorageClass": "GLACIER" }
      ],
      "Expiration": { "Days": 365 },
      "NoncurrentVersionExpiration": { "NoncurrentDays": 30 }
    },
    {
      "ID": "drop-unfinished-uploads",
      "Status": "Enabled",
      "Filter": { "Prefix": "" },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
    }
  ]
}
```

```bash
aws s3api put-bucket-lifecycle-configuration --bucket example-bucket \
  --lifecycle-configuration file://lifecycle.json
```

In a versioned bucket, a log is current for a year, then hidden behind a delete marker, and permanently deleted 30 days later.

## When rules overlap

An object gets at most one lifecycle action per day. When several rules match, S3 generally chooses the cheapest outcome:

- the shorter of two expirations wins;
- permanent deletion beats transition, and transition beats creating a delete marker;
- between two transitions, the lower-cost class generally wins: Flexible Retrieval beats Standard-IA. Intelligent-Tiering is an exception, preferred over every class except Flexible Retrieval and Deep Archive.

Overlap is not always a conflict: one rule can transition `logs/` at 30 days while a bucket-wide rule deletes at a year, and both happen.

## Things lifecycle ignores or respects

- A **bucket policy cannot block it**. A policy that denies everything does not stop lifecycle deleting objects; disable the rule instead.
- **Object Lock** is respected: locked noncurrent versions are left alone.
- Objects whose replication is `Pending` or `Failed` are not expired.
- With a tag filter, the tags are checked again when the action runs. Removing a tag may or may not be in time.
- Rule changes can take up to 15 minutes to propagate.

Related expiry features live elsewhere: DynamoDB Time to Live is in the DynamoDB topic, and log retention periods are in the Logs topic.

## How the exam asks

- *"Move data to cheaper storage after N days with the least operational overhead."* A lifecycle transition rule, not a scheduled function.
- *"A versioned bucket's cost grows although objects expire."* Add `NoncurrentVersionExpiration`.
- *"Storage is larger than the objects listed."* Old versions, or unfinished multipart parts.
- *"Remove only objects of a certain kind."* A prefix or tag filter.

The traps:

- Expecting `Expiration` to free space in a versioned bucket.
- Expecting an expiration rule to delete incomplete uploads.
- Trying to transition from a Glacier class back to Standard-IA.
- Protecting data from a lifecycle rule with a bucket policy.
- Forgetting that a new rule hits existing objects at once.

## Recap

- Rules are a filter plus transition and expiration actions, applied to old and new objects.
- Transitions go only towards colder classes, and small objects are skipped by default.
- Versioned buckets need noncurrent actions to delete anything for real.
- Abort incomplete multipart uploads with a separate action.

## Sources

- [Managing the lifecycle of objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html)
- [Lifecycle configuration elements](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html)
- [Adding filters to Lifecycle rules](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-filters.html)
- [Transitioning objects using Amazon S3 Lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html)
- [Expiring objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html)
- [How Amazon S3 handles conflicts in lifecycle configurations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-conflicts.html)
- [Examples of S3 Lifecycle configurations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-configuration-examples.html)
- [Configuring a bucket lifecycle configuration to delete incomplete multipart uploads](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html)
