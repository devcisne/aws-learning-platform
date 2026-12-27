## What CloudTrail answers

CloudWatch metrics tell you *how the system behaves*. **AWS CloudTrail** tells you *who did what*. It records activity in your account as **events**: actions taken by IAM identities and services through the console, SDKs and command line tools, plus some non-API activity such as console sign-ins. A record is JSON that identifies, among other things, the action (`eventName`), the service (`eventSource`) and the caller (`userIdentity`).

When a security group changed, a function's configuration was edited or a table disappeared, CloudTrail is where you look. It is not an application log: it does not contain what your code printed, and it is not a performance tool.

## Four kinds of events

| Events | What they cover | Logged by default |
| --- | --- | --- |
| Management | operations on resources (control plane) | yes |
| Data | operations on or inside a resource (data plane) | no, charged |
| Network activity | API calls made through your VPC endpoints | no, charged |
| Insights | unusual API call or error rates | no, charged |

**Management events** are things such as attaching a policy, creating a subnet or creating a trail. They can be filtered into **read** events (they only look, such as `Describe` calls) and **write** events (they change, or might).

**Data events** are the high-volume operations: `GetObject`, `PutObject` and `DeleteObject` on S3 objects, Lambda `Invoke`, SNS `Publish`, and many more. They are **off** until you select the resources you want. CloudTrail cannot answer "who deleted this object?" afterwards if data events were not already being logged.

As a rule of thumb, *creating or configuring* a resource is management and *using* it is data: creating a function is a management event, invoking it is a data event. There are exceptions. KMS cryptographic calls such as `Encrypt`, `Decrypt` and `GenerateDataKey` use a key, yet they are **management** events (read), logged by default unless you exclude them.

## Event history: what you get for free

Every account has **Event history**: a searchable, downloadable and immutable record of the past **90 days** of **management** events in a Region. There is nothing to set up and viewing it costs nothing, from the console, with `aws cloudtrail lookup-events` or with the `LookupEvents` API.

```bash
aws cloudtrail lookup-events \
  --lookup-attributes AttributeKey=EventName,AttributeValue=DeleteTable
```

Its limits define when you need more:

- only 90 days;
- only management events, so no object reads or function invocations;
- one Region at a time;
- searching filters on a single attribute.

Event history is independent of any trail you create: changing a trail does not change it.

## Trails

A **trail** is a configuration that delivers events continuously to an **S3 bucket** you choose, and optionally to **CloudWatch Logs** and **EventBridge**. Use one to keep records beyond 90 days, to log data events, or to react to events.

- A **multi-Region trail** records all enabled Regions into one bucket, and is the recommended form. Trails created in the console are multi-Region, but the CLI and API create **single-Region** trails by default. A trail in one Region says nothing about activity elsewhere.
- Global services such as IAM, CloudFront and STS through its global endpoint record their events in **US East (N. Virginia)** for trails. Calls to a Regional STS endpoint are recorded in that Region.
- An **organization trail** logs every account of an AWS Organization. Member accounts can see it but cannot change or delete it.
- Delivery takes about **5 minutes** on average and is not guaranteed to be that fast. Events do not appear in any particular order.
- One copy of your management events delivered to S3 is free of CloudTrail charges; S3 storage is not.
- How long you keep the files is up to you: S3 lifecycle rules can archive or delete them.
- Log files can be encrypted with a KMS key, and **log file integrity validation** lets you verify they were not changed after delivery.

### Selecting data events

**Advanced event selectors** choose exactly which data events to log, by fields such as `eventName` and `resources.ARN`. Narrow selectors are how you control cost. This example logs management events, plus deletions of objects in one bucket:

```bash
aws cloudtrail put-event-selectors --trail-name audit \
  --advanced-event-selectors '[
    {"Name": "management", "FieldSelectors": [
      {"Field": "eventCategory", "Equals": ["Management"]}]},
    {"Name": "invoice deletes", "FieldSelectors": [
      {"Field": "eventCategory", "Equals": ["Data"]},
      {"Field": "resources.type", "Equals": ["AWS::S3::Object"]},
      {"Field": "eventName", "Equals": ["DeleteObject"]},
      {"Field": "resources.ARN", "StartsWith": ["arn:aws:s3:::invoices/"]}]}
  ]'
```

The first selector is there so that management events keep being logged by this configuration. The second matches only events named `DeleteObject` on objects in that bucket, so reads and other writes are not logged.

Be careful on a trail that already exists: applying advanced event selectors **overwrites its basic event selectors**. Check the current ones with `aws cloudtrail get-event-selectors` and include their coverage in the new list, or you can silently stop logging something.

## Acting on events

CloudTrail records; other services notify.

**CloudWatch Logs and an alarm.** Send a trail to a log group, create a **metric filter** that counts matching events, and alarm on that metric with an SNS action. A filter for security group changes looks like this:

```
{ ($.eventName = AuthorizeSecurityGroupIngress) || ($.eventName = AuthorizeSecurityGroupEgress) || ($.eventName = RevokeSecurityGroupIngress) || ($.eventName = RevokeSecurityGroupEgress) || ($.eventName = CreateSecurityGroup) || ($.eventName = DeleteSecurityGroup) }
```

The same technique covers console sign-in failures or IAM policy changes.

**EventBridge.** Events that your trails log are available in EventBridge, where a rule can invoke a Lambda function or publish to SNS as each matching event arrives. Events arrive on the event bus of the Region they belong to, even with a multi-Region trail.

Choose the alarm route when the condition is a count or a threshold ("more than three failed sign-ins in five minutes"), and a rule when every single occurrence should trigger something.

## Insights and Lake

**CloudTrail Insights** learns the normal rate of API calls and errors in your account (the baseline) and logs an event when current activity departs from it, for example a sudden burst of write calls or of `AccessDeniedException`. It must be enabled, costs extra, and after it is first enabled on a trail it can take up to 36 hours to deliver anything. It finds *unusual* activity; it does not replace a rule for a *specific* action.

**CloudTrail Lake** stores events in **event data stores** that you query with **SQL**. Storage, ingestion and queries are charged. With a trail you get files in S3; with Lake you get a queryable store.

## How the exam asks

- *"Find who terminated an instance last week."* Event history. Nothing needs to be set up.
- *"Keep an audit record of API activity for several years."* A trail to S3, with a lifecycle policy. Event history stops at 90 days.
- *"Record who reads or deletes objects, or who invokes a function."* Enable **data events**. A default trail is the trap.
- *"Cover every Region and every account."* A multi-Region organization trail.
- *"Prove the logs were not tampered with."* Log file integrity validation. Encryption protects confidentiality, not proof of integrity.
- *"Notify when anyone changes a security group."* EventBridge, or CloudWatch Logs with a metric filter and alarm. CloudTrail alone does not notify anyone.
- *"Detect an abnormal surge of API calls."* CloudTrail Insights.
- *"Why is my function slow?"* Not CloudTrail: metrics, logs and traces.

## Recap

- CloudTrail answers who did what, and when.
- Management events are on by default; data events are off and charged.
- Event history: free, 90 days, management events, per Region.
- A trail delivers to S3 for long retention, optionally to CloudWatch Logs and EventBridge.
- Multi-Region for coverage, integrity validation for trust, selectors for cost.

## Sources

- [CloudTrail concepts](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-concepts.html)
- [How CloudTrail works](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/how-cloudtrail-works.html)
- [Logging management events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-management-events-with-cloudtrail.html)
- [Logging data events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html)
- [Working with CloudTrail Insights](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-insights-events-with-cloudtrail.html)
- [Creating CloudWatch alarms for CloudTrail events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudwatch-alarms-for-cloudtrail.html)
