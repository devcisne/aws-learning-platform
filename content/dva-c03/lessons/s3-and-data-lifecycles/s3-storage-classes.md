## One property per object

Every object has a **storage class**. The class is a trade: cheaper storage in exchange for a charge to read, a minimum time you pay for, slower access or less redundancy. You pick it from how the data is read, not from what the data is.

New objects get **S3 Standard** unless the upload names another class or the bucket has a different default. A class on the request beats the bucket default:

```bash
aws s3api put-object --bucket example-bucket --key reports/2026.csv \
  --body 2026.csv --storage-class STANDARD_IA
```

Through the API this is the `x-amz-storage-class` header, on `PutObject` and `CreateMultipartUpload`. You can change the class of an existing object later, by hand or with a lifecycle rule (next lesson).

## The classes

| Class (API value) | Read pattern it fits | Minimum duration |
|---|---|---|
| Standard (`STANDARD`) | frequent | none |
| Intelligent-Tiering (`INTELLIGENT_TIERING`) | unknown or changing | none |
| Standard-IA (`STANDARD_IA`) | about monthly | 30 days |
| One Zone-IA (`ONEZONE_IA`) | monthly, can be re-created | 30 days |
| Express One Zone (`EXPRESS_ONEZONE`) | very latency-sensitive | none |
| Glacier Instant Retrieval (`GLACIER_IR`) | about quarterly | 90 days |
| Glacier Flexible Retrieval (`GLACIER`) | once or twice a year | 90 days |
| Glacier Deep Archive (`DEEP_ARCHIVE`) | less than yearly | 180 days |

All of these are designed for eleven nines of durability (99.999999999%). What differs is **availability** and the number of Availability Zones. Standard is designed for 99.99% availability, Standard-IA, Intelligent-Tiering and Glacier Instant Retrieval for 99.9%, and One Zone-IA for 99.5%. One Zone-IA and Express One Zone keep data in a **single Availability Zone**; the others use at least three.

An older class, Reduced Redundancy, has lower durability, and AWS recommends not using it.

### Minimum duration and minimum size

The **minimum storage duration** is a billing rule, not a lock. You can delete the object at any time, but if you delete, overwrite or transition it early, you pay for the remaining days. A file kept 5 days in Standard-IA is billed for 30.

The IA classes and Glacier Instant Retrieval also bill a **minimum of 128 KB** per object. Millions of tiny files in an "infrequent" class can cost more than in Standard.

## Infrequent access

**Standard-IA** and **One Zone-IA** read in milliseconds, like Standard. They charge a **retrieval fee** per gigabyte, which is why they only pay off for data you read rarely.

Choose between them by asking what happens if a whole Availability Zone is destroyed:

- **Standard-IA**: the data survives. Use it for your primary or only copy.
- **One Zone-IA**: the data may be lost. It is cheaper. Use it for data you can re-create, or for replicas.

## Intelligent-Tiering

When you cannot predict access, a wrong guess is expensive either way: retrieval fees if the data turns out to be popular, high storage cost if it sits in Standard unread. **S3 Intelligent-Tiering** watches each object and moves it between access tiers for a small monthly monitoring fee per object, with **no retrieval fees**.

| Tier | Entered after no access for | Access |
|---|---|---|
| Frequent Access | (starting tier) | milliseconds |
| Infrequent Access | 30 days | milliseconds |
| Archive Instant Access | 90 days | milliseconds |
| Archive Access (opt in) | 90 days or more | restore first |
| Deep Archive Access (opt in) | 180 days or more | restore first |

Reading an object in the Infrequent or Archive Instant tier moves it back to Frequent. A `HEAD` request, a listing or a tag change does not count as access. Objects under 128 KB are not monitored and always stay in Frequent.

The two archive tiers are optional because they break the assumption that a `GET` works. Activate them only if your application can cope with asynchronous access. The object keeps the class `INTELLIGENT_TIERING` whichever tier it is in.

## The Glacier classes

These are still S3 objects in S3 buckets, not the separate Amazon Glacier service with its vaults.

- **Glacier Instant Retrieval** is read with a normal `GET`, in milliseconds, with the same performance as Standard-IA. Compared with Standard-IA, storage is cheaper and access costs more. Typical use: medical records that are rarely opened but must appear at once.
- **Glacier Flexible Retrieval** is **archived**: a `GET` does not work until you restore it. Retrieval takes minutes to hours.
- **Glacier Deep Archive** is also archived, is the cheapest, and takes hours. It suits multi-year compliance retention.

| Retrieval option | Flexible Retrieval | Deep Archive |
|---|---|---|
| Expedited | 1 to 5 minutes | not available |
| Standard (default) | 3 to 5 hours | within 12 hours |
| Bulk (cheapest) | 5 to 12 hours, free | within 48 hours |

The times are typical, not guaranteed. The Expedited figure applies to objects under 250 MB, and Expedited requests can be refused when demand is high unless you have bought **provisioned capacity**.

Each archived object also carries 40 KB of extra metadata that you pay for. Combining many small files into a few large ones before archiving avoids much of that overhead.

## Restoring an archived object

A restore creates a **temporary copy** that lasts for the number of days you ask for. The object's storage class does not change, and while the copy exists you pay for both.

```bash
aws s3api restore-object --bucket example-bucket --key logs/2024.gz \
  --restore-request '{"Days":7,"GlacierJobParameters":{"Tier":"Bulk"}}'

# "Restore" shows ongoing-request="true", later "false" with an expiry date
aws s3api head-object --bucket example-bucket --key logs/2024.gz
```

The request only starts the job, so an application must not read straight after it. Rather than polling, subscribe to the `s3:ObjectRestore:Completed` event. To make the object permanently available, restore it and then **copy** it to a new storage class. For many objects, S3 Batch Operations can issue the restores in one job.

Intelligent-Tiering archive tiers differ: the restore request takes no `Days`, and the object moves back to the Frequent Access tier.

## How the exam asks

The stem describes how often data is read, how quickly it must come back and what may be lost, then asks for the most cost-effective class.

- *"Access patterns are unpredictable."* Intelligent-Tiering.
- *"Rarely read, must be available in milliseconds."* Standard-IA, or Glacier Instant Retrieval when reads are about quarterly.
- *"Can be regenerated, read about monthly, millisecond access."* One Zone-IA.
- *"Keep for years, a delay of hours is fine."* Deep Archive.
- *"Archive must be available within a few minutes."* Flexible Retrieval with Expedited.

The traps:

- Picking One Zone-IA for the only copy of important data.
- Putting short-lived or tiny objects into a class with a 30-day or 128 KB minimum.
- Assuming every Glacier class needs a restore. Instant Retrieval does not.
- Asking for Expedited retrieval from Deep Archive, which does not offer it.
- Expecting a restore to move the object back to Standard. It only makes a temporary copy.

## Recap

- The class trades storage price against retrieval fees, minimum duration, delay and zone resilience.
- Unknown access: Intelligent-Tiering. Known and rare: IA or Glacier.
- Flexible Retrieval and Deep Archive need a restore; Instant Retrieval does not.
- A restore is a temporary copy. Copy it to another class to make it permanent.

## Sources

- [Understanding and managing Amazon S3 storage classes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html)
- [Setting the storage class of an object](https://docs.aws.amazon.com/AmazonS3/latest/userguide/sc-howtoset.html)
- [How S3 Intelligent-Tiering works](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intelligent-tiering-overview.html)
- [Understanding S3 Glacier storage classes for long-term data storage](https://docs.aws.amazon.com/AmazonS3/latest/userguide/glacier-storage-classes.html)
- [Understanding archive retrieval options](https://docs.aws.amazon.com/AmazonS3/latest/userguide/restoring-objects-retrieval-options.html)
- [Restoring an archived object](https://docs.aws.amazon.com/AmazonS3/latest/userguide/restoring-objects.html)
