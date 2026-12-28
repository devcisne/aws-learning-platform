## A live feed of your logs

A **subscription filter** sends matching log events to another system as they are ingested. Where a metric filter keeps a number and throws the event away, a subscription delivers the event itself, so that something can act on it: alert with details, enrich it, index it for search, or store it elsewhere.

Events usually arrive within a few minutes, typically less than three. That is near real time, not instant.

A subscription filter has a **filter pattern** (the same syntax as metric filters, with `""` matching everything) and exactly one **destination**:

| Destination | What to know |
| --- | --- |
| AWS Lambda | Your code runs on each delivery; no IAM role |
| Kinesis Data Streams | Needs a role; size the stream for the volume |
| Amazon Data Firehose | Needs a role; can deliver on to S3 |
| HTTPS endpoint (OTLP) | For a third-party observability platform |

You can also stream a log group to Amazon OpenSearch Service for search. An OTLP destination authenticates with a credential held in Secrets Manager and works only within one account.

Subscriptions require a **Standard** class log group.

### How many filters

A log group can have up to **five** subscription filters. Separately, an account can have **one account-level subscription filter per Region**, which applies to all log groups, minus any that its selection criteria exclude (`NOT IN` is the only operator). Use the account-level one when new log groups must be covered automatically.

## What the destination receives

The data is **gzip-compressed**. A Lambda function gets it base64-encoded in `awslogs.data`; a Kinesis record holds the gzip bytes. Unpacked, it is a JSON envelope:

```json
{
  "messageType": "DATA_MESSAGE",
  "owner": "111122223333",
  "logGroup": "shop-application",
  "logStream": "example-stream",
  "subscriptionFilters": ["errors"],
  "logEvents": [
    {"id": "3195...", "timestamp": 1432826855000, "message": "..."}
  ]
}
```

One delivery can carry several events (batching happens when possible but is not guaranteed), so loop over `logEvents`. CloudWatch Logs can also send a `CONTROL_MESSAGE`, mainly to check that the destination is reachable, which your code should ignore.

The envelope also says where the events came from. `logGroup` and `logStream` name the source, and `subscriptionFilters` lists the filters that matched, so one function can serve several log groups and still tell them apart. The `message` of each event is the log text, with any data covered by a data protection policy masked. If the application logs JSON, parse that string a second time to reach its fields.

```python
import base64, gzip, json

def lambda_handler(event, context):
    payload = base64.b64decode(event["awslogs"]["data"])
    batch = json.loads(gzip.decompress(payload))
    if batch["messageType"] != "DATA_MESSAGE":
        return
    for log_event in batch["logEvents"]:
        forward(log_event["id"], log_event["message"])  # your own function
```

**Delivery is at least once.** A duplicate can occur, so make the processing idempotent. Each event has a unique `id` that can serve as the key: the system that receives the side effect should ignore a repeat of it, for example through a conditional write, as in the DynamoDB lesson on conditional writes. Remembering IDs in a variable is not enough, because concurrent execution environments do not share memory and any of them can be replaced.

## Permissions

Who must grant what depends on the destination.

For **Lambda**, no role is involved. The function's resource-based policy must let CloudWatch Logs invoke it:

```bash
aws lambda add-permission \
  --function-name log-processor \
  --statement-id cloudwatch-logs \
  --principal logs.amazonaws.com \
  --action lambda:InvokeFunction \
  --source-arn "arn:aws:logs:us-east-1:111122223333:log-group:shop-application:*" \
  --source-account 111122223333

aws logs put-subscription-filter \
  --log-group-name shop-application \
  --filter-name errors \
  --filter-pattern '{ $.level = "ERROR" }' \
  --destination-arn arn:aws:lambda:us-east-1:111122223333:function:log-processor
```

For **Kinesis Data Streams** or **Firehose**, CloudWatch Logs assumes an IAM role that you pass with `--role-arn`. Its trust policy names `logs.amazonaws.com`, its permissions allow writing to the destination (`kinesis:PutRecord` for a stream), and an `aws:SourceArn` condition guards against the confused deputy problem.

## Failures and throttling

For Lambda, Kinesis and Firehose destinations, what happens after a failed delivery depends on the kind of error:

- **Retryable** errors, such as throttling or a server error: CloudWatch Logs retries for up to 24 hours, then drops the data.
- **Non-retryable** errors, such as `AccessDeniedException` or `ResourceNotFoundException`: it does not retry that delivery. The filter is disabled for up to 10 minutes, and **the logs from that period are skipped**.

So a broken permission loses data, while a slow destination mostly delays it.

**OTLP endpoints follow different rules.** HTTP 401, 403, 429, 502, 503 and 504, timeouts and connection errors are retried for up to 24 hours after ingestion. A failing endpoint or rejected credential pauses delivery and does not disable the filter. Other responses, including redirects, drop the affected events. Size the destination for the volume. For Kinesis, the default distribution groups data by log stream, so one very busy stream can hit one shard hard. Setting distribution to `random` spreads records more evenly, and on-demand capacity mode absorbs changes in load. The `DeliveryThrottling` metric shows throttled events, and a tighter filter pattern reduces what you send.

## The recursion trap

A subscription can feed itself. Suppose a filter covers a log group, and processing the delivered data writes to that same group: each delivery creates new events, which are delivered again. The loop grows ingestion charges quickly.

It does not have to be direct. If a function in the pipeline is attached to a VPC whose flow logs go to CloudWatch Logs, the flow log group can close a loop too. Or logs go through Firehose to S3, a Lambda function processes each new object, and that function's own log group is subscribed: a loop. The rule is **never to subscribe a log group that is part of the delivery workflow**. With an account-level filter, exclude those groups with selection criteria. (For an account-level filter, the destination Lambda function's own group is not sent back to it; other helpers in the pipeline still need excluding.)

## Across accounts

A common design sends logs from many accounts to one security or analytics account. The receiving account offers a destination, usually a Kinesis or Firehose stream, and the sending accounts subscribe their log groups to it. The log group and the destination must be in the **same Region**, although the resource behind the destination can be in another Region.

If the goal is instead to have copies of the log groups in a central account, CloudWatch Logs has a separate feature called log centralization.

## When a subscription is the wrong tool

To copy stored logs to S3 as a one-off, create an **export task**; the bucket must be in the same Region as the logs, and SSE-KMS is supported but DSSE-KMS is not. A subscription only carries events ingested while it is in place. To analyze on a schedule rather than event by event, Logs Insights has scheduled queries.

Data masked by a data protection policy arrives masked at the destination.

## How the exam asks

- *Process each error event in near real time with custom code.* Subscription filter to Lambda, not polling with queries.
- *Archive all new logs to S3 continuously with little code.* Subscription to Firehose. An export task is a one-off copy.
- *The function is never invoked.* Missing resource-based permission for `logs.amazonaws.com`. Adding it to the execution role is the wrong direction.
- *Costs exploded after adding a subscription.* Recursion; exclude the pipeline's own log groups.
- *Records counted twice.* At-least-once delivery; deduplicate on the event `id`.
- *Cover log groups that do not exist yet.* An account-level subscription policy.
- Trap: a subscription on an Essentials group.

## Recap

- Subscriptions deliver matching events to Lambda, Kinesis, Firehose or an OTLP endpoint.
- Payload is gzip (base64 for Lambda); expect batches and duplicates.
- Lambda needs a resource-based permission; Kinesis and Firehose need a role.
- For AWS destinations, retryable errors retry for 24 hours and non-retryable ones skip data; OTLP has its own list.
- Keep the pipeline's own logs out of the subscription.

## Sources

- [Real-time processing of log data with subscriptions](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Subscriptions.html)
- [Subscription filter concepts](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/subscription-concepts.html)
- [Log group-level subscription filters](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/SubscriptionFilters.html)
- [Account-level subscription filters](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/SubscriptionFilters-AccountLevel.html)
- [Log recursion prevention](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Subscriptions-recursion-prevention.html)
- [Cross-account cross-Region subscriptions](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CrossAccountSubscriptions.html)
- [Export log data to Amazon S3](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/S3ExportTasksConsole.html)
- [Protect sensitive log data with masking](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data.html)
