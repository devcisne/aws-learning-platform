## Push triggers

Amazon S3 and Amazon SNS **push** events to Lambda. The trigger is stored and managed by the service that produces the events, not by Lambda, and there is no poller or batch setting to tune. Both invoke **asynchronously**, so everything in the first lesson applies: Lambda queues the event, retries function errors, and discards what still fails unless you configured a destination or dead-letter queue on the function.

Because the other service calls your function, it needs permission in the function's **resource-based policy**. The execution role is for what your code does, such as reading the uploaded object. The difference between the two policies is covered in "Permissions and VPC access".

## Amazon S3

S3 can send an event when an object is created or deleted. You configure the notification on the bucket. The event names the bucket and object key and describes what happened; it does not contain the object, so the function reads it from S3.

The console adds the permission for you. With the API, CLI or infrastructure as code, add it **first**, because S3 checks it when you save the notification. A statement looks like this:

```json
{
  "Sid": "allow-s3-invoke",
  "Effect": "Allow",
  "Principal": { "Service": "s3.amazonaws.com" },
  "Action": "lambda:InvokeFunction",
  "Resource": "arn:aws:lambda:us-east-2:123456789012:function:thumbnail",
  "Condition": {
    "StringEquals": { "aws:SourceAccount": "123456789012" },
    "ArnLike": { "aws:SourceArn": "arn:aws:s3:::example-uploads" }
  }
}
```

The source account condition matters because bucket ARNs contain no account ID: if you delete the bucket, someone else could create one with the same name.

Commands that attach a whole policy, such as `put-resource-policy`, **replace** every existing statement. `add-permission` adds one.

To send the event to an alias instead of the unqualified function, use the alias ARN in the notification and in the permission.

## Amazon SNS

A function can subscribe to a **standard** SNS topic, in its own account or another one; FIFO topics are not supported. The message arrives in `Records[0].Sns.Message`, with its subject, attributes and topic ARN.

```bash
aws lambda add-permission --function-name notify \
  --statement-id allow-orders-topic --action lambda:InvokeFunction \
  --principal sns.amazonaws.com \
  --source-arn arn:aws:sns:us-east-1:123456789012:orders

aws sns subscribe --protocol lambda \
  --topic-arn arn:aws:sns:us-east-1:123456789012:orders \
  --notification-endpoint arn:aws:lambda:us-east-1:123456789012:function:notify
```

There are two separate retry layers, and they answer different failures. If SNS cannot reach Lambda or the message is rejected, **SNS** retries at increasing intervals over several hours. Once Lambda has accepted the message, a failing function is retried by **Lambda**'s asynchronous rules. Delivery is at least once, so keep the handler idempotent; Powertools for AWS Lambda has a utility for that.

Fanning one message out to several consumers, and putting a queue between a topic and a function, belong to "SQS, SNS and EventBridge".

## Event filtering

A function that receives every record but acts on a small fraction pays for invocations it did not need. **Event filtering** lets an event source mapping discard records before they invoke anything. It exists for SQS, Kinesis, DynamoDB streams, Amazon MQ and Apache Kafka. It is a mapping feature, so it does not apply to S3 or SNS triggers. Those are filtered at the source: S3 on the event notification, by object key prefix and suffix, and SNS with a filter policy on the subscription.

A mapping holds a `FilterCriteria` with a list of patterns, by default up to five (ten with a quota increase). Patterns are **ORed**: a record passes if it matches any one. Fields inside a single pattern are **ANDed**. The syntax is the one EventBridge uses.

The key for your data depends on the source: `body` for SQS, `data` for Kinesis and `dynamodb` for DynamoDB streams. Metadata fields are matched at the top level.

```bash
aws lambda update-event-source-mapping \
  --uuid a1b2c3d4-5678-90ab-cdef-11111EXAMPLE \
  --filter-criteria '{"Filters": [{"Pattern": "{\"body\": {\"State\": [\"WA\"]}}"}]}'
```

This passes SQS messages whose body has `State` equal to `WA`. A pattern can also express numeric ranges, prefixes, suffixes, `anything-but` and `exists`. Strings match character by character, with no case folding, so `wa` does not match `WA` unless you use `equals-ignore-case`. Exact matching treats numbers as strings too, so `300` and `300.0` are not equal; for ranges, use the `numeric` operator.

What happens to a record that does not match depends on the source, and this is important:

| Source | Unmatched record |
|---|---|
| SQS | **Deleted** from the queue |
| Kinesis, DynamoDB | Skipped; it stays until it expires |

So do not filter a queue whose other messages something else still needs: they are removed.

A common use is the archive function from the previous lesson. This pattern passes only items deleted by Time to Live:

```json
{ "userIdentity": { "type": ["Service"], "principalId": ["dynamodb.amazonaws.com"] } }
```

Checking the same condition in your handler gives the same result, but you pay for every invocation.

## Recursive loops

A function that writes to the thing that triggers it can feed itself. An image function that saves a thumbnail into the upload bucket invokes itself on the thumbnail, then on the thumbnail of the thumbnail. Loops bring unexpected charges and can consume the account's concurrency.

Prevent them by design: write output to a **different** bucket, or trigger only on a prefix such as `incoming/` and write elsewhere. Check variables that define source and target, a common source of the mistake.

Lambda also has **recursive loop detection**, on by default and free. It follows a chain of requests using AWS X-Ray trace header metadata (you do not need to enable tracing). After about 16 invocations in one chain, it stops the next one.

Its limits are what the exam tests:

- It detects loops between functions and **SQS, S3, SNS and EventBridge custom event buses**, and loops made only of Lambda functions. A loop through another service, such as **DynamoDB**, is not stopped.
- Your function must use a supported, recent enough AWS SDK.
- With SQS, the message keeps being received, and blocked, until `maxReceiveCount` moves it to the queue's dead-letter queue.
- A stopped event goes to the function's destination or DLQ if configured. Do not point that at the resource that invokes the function.

Lambda tells you through the AWS Health Dashboard and email, and the `RecursiveInvocationsDropped` metric counts what it stopped. A design that loops on purpose can set the function's recursion setting to `Allow`.

When a loop is running now, act in this order: set **reserved concurrency to 0** to throttle all invocations, remove or disable the trigger or mapping, then fix the code. CloudWatch and billing alarms catch loops that detection cannot.

## How the exam asks

- *"Invoke only for certain messages, without paying for the rest."* Event filtering on the mapping.
- *"A function processing uploads is running constantly."* A recursive loop: separate buckets or a prefix.
- *"Stop it immediately."* Reserved concurrency 0.
- *"S3 cannot invoke the function."* The resource-based policy, not the execution role.

The traps:

- Filtering an SQS queue and expecting unmatched messages to stay.
- Trusting loop detection for a DynamoDB loop.
- Attaching a new resource-based policy and wiping the statements other triggers rely on.
- Configuring event source mapping settings for an S3 or SNS trigger.

## Recap

- S3 and SNS push asynchronously and need resource-based permission.
- Filtering belongs to mappings; unmatched SQS messages are deleted.
- Break loops by separating input and output; detection is a partial safety net of about 16 invocations.

## Sources

- [Process Amazon S3 event notifications with Lambda](https://docs.aws.amazon.com/lambda/latest/dg/with-s3.html)
- [Invoking Lambda functions with Amazon SNS notifications](https://docs.aws.amazon.com/lambda/latest/dg/with-sns.html)
- [Control which events Lambda sends to your function](https://docs.aws.amazon.com/lambda/latest/dg/invocation-eventfiltering.html)
- [Use Lambda recursive loop detection](https://docs.aws.amazon.com/lambda/latest/dg/invocation-recursion.html)
- [How Lambda processes records from stream and queue-based event sources](https://docs.aws.amazon.com/lambda/latest/dg/invocation-eventsourcemapping.html)
- [DynamoDB Streams and Time to Live](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/time-to-live-ttl-streams.html)
