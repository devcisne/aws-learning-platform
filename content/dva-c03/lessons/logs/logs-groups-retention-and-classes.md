## Events, streams and groups

CloudWatch Logs stores **log events**. An event has only two parts as far as the service is concerned: a timestamp and a message, which must be UTF-8 text. Everything else you may want to know about it, such as a level or a request ID, is something you put in the message or something a tool works out from it later.

Events that come from the same source form a **log stream**: one application instance, one host, one Lambda execution environment. Streams are collected into **log groups**. The group is the unit you actually manage, because these are set on the group and apply to every stream in it:

- how long events are kept;
- who can access them;
- which metric filters and subscription filters watch them;
- whether the data is encrypted with your own KMS key.

That explains a common design question. If two sets of logs need different retention, different readers or different processing, they belong in different groups. Splitting them into streams inside one group achieves nothing, because access to streams is controlled at the group level. There is no limit on the number of streams in a group.

Logs arrive in several ways. Many AWS services send them for you. On EC2 or on premises the CloudWatch agent ships them (and can send metrics too). Your own code or a script can call `PutLogEvents`, which rejects events with a timestamp more than 14 days in the past or more than 2 hours in the future. So you cannot backfill an old file into a new group and expect all of it to be accepted.

Container and API Gateway logging belong to their own topics.

## Where Lambda puts its logs

Lambda captures what your function writes and sends it to CloudWatch Logs, **provided the execution role allows it**. The permissions are:

- `logs:CreateLogGroup`
- `logs:CreateLogStream`
- `logs:PutLogEvents`

The `AWSLambdaBasicExecutionRole` managed policy grants them. If a function runs but leaves no logs, check these permissions first. Logs can also take 5 to 10 minutes to appear after an invocation, so look again before you change anything.

By default the group is `/aws/lambda/<function-name>`, created when the function is first invoked. Each log stream belongs to one instance of the function. On standard Lambda an instance takes one invocation at a time, so concurrent invocations write to different streams. On Lambda Managed Instances, concurrent invocations can share a stream. To find one request you search the group by request ID rather than guessing the stream.

You can point a function at a different group, and several functions can share one, for example all the functions of one application:

```bash
aws lambda update-function-configuration \
  --function-name orders-api \
  --logging-config LogGroup=shop-application
```

In a custom group, stream names include the function name and version, so you can still tell the sources apart. Two details are easy to miss. A custom group name must not begin with `aws/`, or Lambda cannot create it and the logs are not sent. And when you change the group with the CLI, Lambda does not add `logs:PutLogEvents` to the role for you, as the console can.

For a quick check during development, a synchronous invoke can return log output in the response:

```bash
aws lambda invoke --function-name orders-api --log-type Tail out.json \
  --query 'LogResult' --output text | base64 --decode
```

This gives up to 4 KB of that invocation's log.

## Retention

By default, **log data is kept indefinitely**, and you keep paying to store it. Deleting a Lambda function does not delete its log group either. So an account that never sets retention collects logs from functions that no longer exist.

Retention is a setting on the log group that you can change at any time. Events older than the period are marked for deletion. The actual removal typically happens within 72 hours and occasionally takes longer. Marked events no longer add to storage cost, but if you need data to be gone for good, do not assume it disappears at the exact moment it expires.

With AWS SAM or CloudFormation, you can declare the group so that retention is part of the application. The template creates the group, so use this for a function that has not logged yet. If Lambda has already created its group, change the retention of that group instead.

```yaml
LogGroup:
  Type: AWS::Logs::LogGroup
  Properties:
    LogGroupName: !Sub "/aws/lambda/${HelloWorldFunction}"
    RetentionInDays: 7
```

### Account-level retention policies

Setting retention group by group does not cover the group someone creates next week. An **account-level retention policy** applies a period to every log group in the account in that Region, or to the groups whose names start with a prefix. Its enforcement mode is `RETROACTIVE` (existing and future groups) or `NEW_ONLY` (only groups created afterwards). The shortest period it accepts is 30 days.

```bash
aws logs put-account-policy \
  --policy-name baseline \
  --policy-type RETENTION_POLICY \
  --policy-document '{"retentionInDays": 90, "enforcementMode": "RETROACTIVE"}' \
  --dry-run
```

Two rules decide the outcome when settings collide:

1. A matching account-level policy **overrides the log group's own setting, even when the group's period is longer**. A group set to ten years under a 90-day policy loses everything older than 90 days.
2. When several account-level policies match one group, the **longest** period wins, and never expiring counts as the longest.

So to keep a baseline and still protect audit logs, you add a second, longer policy for their prefix. Raising the setting on the audit group itself does not help. **Create the longer prefix policy first**: a policy takes effect 24 hours after you create it, so a baseline created much earlier could expire audit events in the gap. Before creating or changing a policy, run it with `--dry-run`: it changes nothing and reports how many groups would get a shorter, longer or unchanged period.

## Log classes

A log group is created in the **Standard** or the **Essentials** class (formerly Infrequent Access). Essentials costs less to ingest, while storage and Logs Insights query charges are the same in both. The saving comes with fewer features.

| Feature | Standard | Essentials |
| --- | --- | --- |
| Logs Insights queries | Yes | Not `pattern`, `diff`, `unmask` |
| Lambda and Container Insights | Yes | No |
| KMS encryption, data masking, S3 export | Yes | Yes |
| Metric filters | Yes | No |
| Subscription filters | Yes | No |
| Live Tail | Yes | No |
| `GetLogEvents` and `FilterLogEvents` | Yes | No |
| Embedded metric format | Yes | No |

Essentials suits logs you keep for occasional investigation after something happened. Anything that has to react to events as they arrive needs Standard.

**The class cannot be changed after the group is created.** If an Essentials group turns out to need a metric filter, you create a Standard group and send new logs there. Groups also cannot be renamed, and you cannot re-ingest old events into the new one, so choose both the name and the class with care.

A third class, called `Delivery`, exists only for sending Lambda logs on to Amazon S3 or Data Firehose. It keeps events for a fixed two days and does not support Logs Insights.

## Protecting what you keep

Log group data is always encrypted at rest. If you need control of the key, associate a symmetric KMS key with the group. The key policy must let the CloudWatch Logs service principal of that Region, such as `logs.us-east-1.amazonaws.com`, use the key, and a condition on the encryption context can restrict it to one log group. Only data ingested afterwards uses it, and if the key is deleted or CloudWatch Logs loses access to it, that data can no longer be read.

**Deletion protection** is off by default. When you turn it on for a group, deletion operations are blocked until someone disables it. It guards against accidental removal of the group and its streams; it is a different control from retention, which decides when events expire.

Masking personal data in log events with data protection policies belongs to the secrets and sensitive data topic.

## How the exam asks

- *Storage costs for logs keep growing.* Set retention. The trap is assuming old logs expire by default, or go away with the function.
- *Every log group, including future ones, must expire after a period.* An account-level retention policy. Setting each existing group misses new ones.
- *One application needs longer retention than the account baseline.* A second, longer account-level policy. The group's own setting is overridden.
- *A function produces no logs.* Check the execution role's CloudWatch Logs permissions, and the group name if it is custom.
- *Cheaper logs that must still trigger a metric or a stream.* Not Essentials: it has neither metric filters nor subscriptions.

## Recap

- Events form streams (one source each); streams form groups; settings live on the group.
- Lambda needs three `logs:` permissions and writes to `/aws/lambda/<function-name>` unless told otherwise.
- Retention is indefinite by default; expired events take up to about 72 hours to be removed.
- Account-level policies beat group settings; between policies the longest wins.
- Essentials is cheaper to ingest, lacks filters and subscriptions, and the class is permanent.

## Sources

- [Amazon CloudWatch Logs concepts](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogsConcepts.html)
- [Working with log groups and log streams](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html)
- [Log classes](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch_Logs_Log_Classes.html)
- [Logs Insights query syntax](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax.html)
- [Encrypt log data using AWS KMS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/encrypt-log-data-kms.html)
- [Sending Lambda function logs to CloudWatch Logs](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs.html)
- [Configuring CloudWatch log groups](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-loggroups.html)
- [Log and monitor Python Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/python-logging.html)
