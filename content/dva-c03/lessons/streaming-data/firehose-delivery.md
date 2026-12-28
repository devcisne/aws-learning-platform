## What Firehose does

Amazon Data Firehose is a fully managed service that **delivers streaming data to a destination**. You do not write a consumer or manage servers. You create a **Firehose stream**, send data to it, and Firehose loads it into the destination you configured.

Destinations include Amazon S3, Amazon Redshift, Amazon OpenSearch Service and OpenSearch Serverless, Splunk, Apache Iceberg tables, and HTTP endpoints, including those of third-party providers such as Datadog.

The contrast with Kinesis Data Streams is the point to hold on to. A data stream **stores** records so that your consumers can read them, replay them and keep their own position. Firehose **moves** records somewhere. When the requirement is "get this data into S3 with the least operational work", that is Firehose. When the requirement is custom real-time processing by several applications, that is a data stream.

Kinesis Data Streams can also deliver to S3 or Iceberg tables by itself, on On-demand streams, with S3 objects kept in the source format. Firehose remains the answer when the scenario needs a transformation with your own code or one of its other destinations.

## Two ways in

**Direct PUT:** producers write to the Firehose stream with `PutRecord` or `PutRecordBatch`. A record can be up to 1,000 KB.

```python
import json
import boto3

firehose = boto3.client("firehose")

firehose.put_record(
    DeliveryStreamName="clicks-to-s3",
    Record={"Data": (json.dumps({"page": "/cart"}) + "\n").encode("utf-8")},
)
```

The newline is deliberate, for a reason explained below. The Kinesis Agent can send files to a Firehose stream too.

**A Kinesis data stream as the source:** Firehose reads an existing data stream. Producers keep writing to the data stream, and in this setup the Firehose `PutRecord` and `PutRecordBatch` operations are disabled. This is the common design when real-time consumers and archiving both need the same records:

- your application or Lambda function consumes the data stream in real time;
- Firehose reads the same stream and writes it to S3.

In this role Firehose is an ordinary shared-throughput consumer. It calls `GetRecords` once a second on each shard (twice if full backup is enabled), and those calls count against the shard's limits together with every other shared reader. Several Firehose streams can read one data stream, but each one uses part of that budget. It starts reading at `LATEST`, so records already in the data stream when you connect it are not delivered. If producers used KPL aggregation, Firehose de-aggregates the records before transforming or delivering them.

## Buffering: why it is not instant

Firehose does not write each record as it arrives. It **buffers** until a size or a time interval is reached, whichever comes first, then delivers the batch. For S3, the records of a batch are concatenated into one object.

Larger buffers mean fewer, larger objects and more delay. Smaller buffers mean fresher data and more objects. Buffering is the reason Firehose suits near-real-time loading, and not a reaction to each event within milliseconds. For that, consume the data stream directly.

By default, concatenation adds **no delimiter**. JSON records then run together as `{...}{...}`, which tools that expect one object per line cannot read. Either add the newline yourself, in the producer or in a transformation, or enable the new line delimiter option of the S3 destination.

For Redshift, Firehose first writes to S3 and then issues a `COPY` command to load the cluster, so an S3 bucket is part of the design.

## Transforming records with Lambda

Firehose can call your Lambda function to change data before delivery: convert formats, remove fields, enrich or filter. It buffers incoming data (1 MB by default for most destinations, or 60 seconds) and invokes the function **synchronously** with each batch. Two limits shape the function: the request and the response are each at most **6 MB**, and an invocation may take at most **5 minutes**.

For every record it receives, the function must return:

| Field | Value |
|---|---|
| `recordId` | The same ID that came in |
| `result` | `Ok`, `Dropped` or `ProcessingFailed` |
| `data` | The output payload, base64 encoded |

`Dropped` is for records you filtered out on purpose, and counts as success. `ProcessingFailed` marks a record you could not transform. A missing field or a changed `recordId` is treated as a transformation failure.

Changing the file format does not need your own code: Firehose has built-in record format conversion, for example to Parquet, configured separately from the Lambda transformation.

This sketch handles one record, with `payload` as its base64 data. It is **not a complete handler**: every record needs such a result, but the pages behind this lesson do not show how the event and the response wrap the records. Take that structure from the Firehose documentation before writing the handler.

```python
import base64
import json

def transform(record_id, payload):
    try:
        item = json.loads(base64.b64decode(payload))
        if item.get("type") == "heartbeat":
            return {"recordId": record_id, "result": "Dropped", "data": payload}
        item.pop("email", None)
        line = (json.dumps(item) + "\n").encode("utf-8")
        return {
            "recordId": record_id,
            "result": "Ok",
            "data": base64.b64encode(line).decode("ascii"),
        }
    except (ValueError, TypeError, AttributeError):
        # Not a JSON object: report it for this record, keep the batch
        return {"recordId": record_id, "result": "ProcessingFailed", "data": payload}
```

Catching the error per record matters: one malformed record should be marked as failed, not make the whole invocation fail. You can also have Firehose back up the untransformed source records to S3, which lets you rebuild the output if the transformation had a bug.

## When delivery fails

Behavior depends on the destination.

| Destination | On failure |
|---|---|
| S3 | Keeps retrying |
| Redshift, OpenSearch | Retries for a set duration (0 to 7,200 s), then records what was skipped in S3 |
| Splunk, HTTP endpoint | Retries for a set duration, then backs up the data to S3 |

For S3 the limit depends on the source. With Direct PUT, retries continue for up to 24 hours, and Firehose keeps data no longer than that: after it, the data is lost. With a data stream as source, retries continue as long as the stream's retention period allows, which is one more reason to put a data stream in front when loss is unacceptable.

Records that fail in the Lambda transformation or in Parquet conversion go to an S3 error location. And if Firehose can write neither to the destination nor to the backup bucket, it pauses delivery until one of them works. A wrong IAM role or a deleted bucket are typical causes.

Delivery is **at least once**. When an attempt times out but had actually succeeded, the retry can create duplicates, at destinations such as OpenSearch, Splunk, Redshift and HTTP endpoints. S3 and Iceberg table destinations are documented as exceptions. That exception covers only Firehose's own delivery retries: if a producer wrote the same event twice, both copies still reach S3. Design the destination or its queries to tolerate repeats.

## How the exam asks

- *"Load streaming data into S3, Redshift or OpenSearch with the least operational overhead"*: Firehose. Trap: a KCL application or a Lambda consumer that you have to write and run.
- *"Real-time consumers and an archive of the same data"*: a data stream, with Firehose as one of its consumers. Trap: calling `PutRecordBatch` on a Firehose stream that reads from a data stream.
- *"Modify records before they arrive"*: the Lambda transformation. Trap: a second job that rewrites the objects afterwards.
- *"JSON objects in S3 are stuck together"*: add newline delimiters.
- *"Replay the data or react in milliseconds"*: not Firehose alone, which buffers and only delivers; keep a data stream.
- Trap: assuming a Firehose stream keeps data as long as you like. With an S3 destination, Direct PUT data is lost after 24 hours of failed delivery. Other destinations have their own retry durations and S3 backup or error records.

## Recap

- Firehose delivers to destinations; a data stream stores for consumers.
- Sources: Direct PUT, or a data stream (read from `LATEST`, as a shared consumer).
- Buffering by size or time makes delivery near real time, not instant.
- Transformation returns `recordId`, `result` and `data` for every record.
- Failed deliveries are retried, then backed up or skipped, depending on the destination.
- Delivery is at least once, so some destinations can receive duplicates.

## Sources

- [What is Amazon Data Firehose?](https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html)
- [Configure source settings for Amazon Kinesis Data Streams](https://docs.aws.amazon.com/firehose/latest/dev/writing-with-kinesis-streams.html)
- [Transform source data](https://docs.aws.amazon.com/firehose/latest/dev/data-transformation.html)
- [Required parameters for data transformation](https://docs.aws.amazon.com/firehose/latest/dev/data-transformation-status-model.html)
- [Understand data delivery](https://docs.aws.amazon.com/firehose/latest/dev/basic-deliver.html)
- [Handle data delivery failures](https://docs.aws.amazon.com/firehose/latest/dev/retry.html)
- [Write to Kinesis Data Streams using Kinesis Agent](https://docs.aws.amazon.com/streams/latest/dev/writing-with-agents.html)
- [Amazon Kinesis Data Streams terminology and concepts](https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html)
