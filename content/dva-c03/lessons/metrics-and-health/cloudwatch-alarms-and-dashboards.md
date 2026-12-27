## What an alarm does

A **metric alarm** watches a metric, or the result of a metric math expression, compares it with a threshold, and takes actions when its state changes. It has three states:

- `OK`: within the threshold;
- `ALARM`: outside it;
- `INSUFFICIENT_DATA`: the alarm has just started, the metric is not available, or there is not enough data to decide.

`ALARM` is a statement about the data, not an error in your account, and `INSUFFICIENT_DATA` is not a synonym for healthy.

## How an alarm decides

Three settings control evaluation:

- **Period**: how much time each data point summarizes;
- **Evaluation Periods (N)**: how many of the most recent points to look at;
- **Datapoints to Alarm (M)**: how many of those must breach.

With M equal to N, the metric must breach that many times in a row. With M smaller than N, for example 3 of 5, you get an **M out of N** alarm: the breaching points do not have to be consecutive. This is the usual answer to a noisy metric. It ignores a single spike yet still catches a problem that comes and goes.

A shorter period and fewer evaluation periods detect faster and raise more false alarms. For periods of a minute or longer, the alarm is evaluated every minute, except that an alarm whose evaluation periods add up to more than a day is evaluated once an hour. High-resolution metrics allow sub-minute alarm periods, such as 10 or 30 seconds (never 1 or 5), at a higher price. Choose a period no shorter than the metric's own resolution: a metric that arrives every five minutes needs a period of at least 300 seconds.

```bash
aws cloudwatch put-metric-alarm \
  --alarm-name checkout-errors \
  --namespace AWS/Lambda \
  --metric-name Errors \
  --dimensions Name=FunctionName,Value=checkout \
  --statistic Sum \
  --period 60 \
  --evaluation-periods 5 \
  --datapoints-to-alarm 3 \
  --threshold 5 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --treat-missing-data notBreaching \
  --alarm-actions arn:aws:sns:us-east-1:111122223333:ops-alerts
```

This alarms when at least 3 of the last 5 minutes each had 5 or more errors.

## Missing data

Many metrics only exist when something happens. An error metric from your own code, or `ThrottledRequests` in DynamoDB, has no points while all is well. You choose what a missing point means:

| Setting | Missing points are | When all are missing |
| --- | --- | --- |
| `missing` (default) | not counted | `INSUFFICIENT_DATA` |
| `notBreaching` | good | `OK` |
| `breaching` | bad | `ALARM` |
| `ignore` | skipped | state does not change |

Pick by what silence means. For a metric that only appears on errors, `notBreaching`. For a heartbeat, or a deployment check where silence suggests that the application is broken, `breaching`. `ignore` keeps whatever state the alarm was in, so an alarm that fired can stay in `ALARM` after the data stops. Alarms on `AWS/DynamoDB` metrics default to ignoring missing data.

The setting is not applied to every gap. CloudWatch looks a little further back than N points, and if it finds N real ones there, it evaluates those and the setting is not used. So one missing minute does not by itself trigger a `breaching` alarm.

Gaps can also work the other way. In a 3-of-3 alarm, if the only real point in recent history is one breach that is now a few periods old, with nothing after it, the alarm goes to `ALARM` even with the default `missing` setting. This is the **premature alarm state**: with sparse data, fewer than M real breaches can raise an alarm.

## Actions

An alarm acts on a **change** of state, not for as long as the state lasts. An alarm that stays in `ALARM` for three hours notifies once. The exception is Auto Scaling actions, which continue while the condition persists.

A metric alarm can:

- publish to an **SNS topic**, which fans out to email, SMS or applications;
- invoke a **Lambda function**, the easiest way to automate a custom response;
- stop, terminate, reboot or recover an **EC2** instance (EC2 metrics only);
- drive **Auto Scaling** or Application Auto Scaling policies;
- create an OpsItem or incident in Systems Manager, or start an investigation.

Most actions can be set separately for each state, so you can also announce the return to `OK`; OpsItems and incidents happen only on entering `ALARM`, and so does starting an investigation. An email subscription to an SNS topic must be **confirmed** before mail arrives. With target tracking scaling, the scaling service creates and manages its alarms itself; do not edit them.

Alarms also work as inputs to deployments: CodeDeploy canaries for Lambda, ECS deployments, CloudFormation rollback triggers and AppConfig can all roll back on an alarm. Those are taught in their own topics.

### EventBridge

Every alarm also sends an event to **EventBridge** when it changes state (and when it is created, updated or deleted), with no action configured on the alarm. CloudWatch guarantees delivery of state change events. A rule can match them and route to targets the alarm itself cannot reach:

```json
{
  "source": ["aws.cloudwatch"],
  "detail-type": ["CloudWatch Alarm State Change"],
  "detail": { "state": { "value": ["ALARM"] } }
}
```

For notifications to people without building anything, **AWS User Notifications** can deliver the same events by email, chat or mobile push.

## Composite alarms

One failing dependency can set off a dozen alarms. A **composite alarm** has no metric of its own: its state comes from a rule over other alarms, using `AND`, `OR`, `NOT` and `AT_LEAST`.

```
ALARM("checkout-errors") AND ALARM("checkout-latency")
AND NOT ALARM("deployment-in-progress")
```

```
AT_LEAST(2, ALARM, ("az1-health", "az2-health", "az3-health"))
```

The usual pattern is to leave the underlying alarms without actions and notify only from the composite. It reduces noise, and it expresses conditions such as "errors and latency together". Composite alarms can notify SNS, invoke Lambda, or create OpsItems and incidents, but they **cannot** perform EC2 or Auto Scaling actions. The alarms they combine must be in the same account and Region as the composite. In a cross-account monitoring account, those underlying alarms can watch metrics from other accounts.

To silence alarms during planned work, **mute rules** suppress actions for a time window and then lift by themselves, while the alarm keeps being evaluated. Muting does not stop the alarm's EventBridge events, so your own EventBridge rules still fire during the window. Disabling alarm actions instead stays off until someone enables them again.

## Dashboards

A **dashboard** shows selected metrics and alarms in one view, so people can judge health at a glance and share the same picture during an incident. It can include graphs, metric math, alarm status, Logs Insights query results and written guidance about what to do. CloudWatch also provides automatic dashboards for your resources.

One dashboard can show data from **several Regions**, and, with cross-account observability, from several accounts through a monitoring account. You can create dashboards in the console or with the `PutDashboard` API from a JSON body, which makes them reproducible. Viewing needs `cloudwatch:GetDashboard` and `cloudwatch:ListDashboards`; editing needs `cloudwatch:PutDashboard`.

A dashboard only informs whoever is looking at it. If someone must be told, you need an alarm.

## How the exam asks

- *"Notify the team by email when errors exceed a threshold."* An alarm with an SNS action. A dashboard is the trap, and so is expecting mail from an unconfirmed subscription.
- *"Occasional one-minute spikes should not page anyone."* M out of N, not a higher threshold that would hide real problems.
- *"The alarm sits in `INSUFFICIENT_DATA` because the metric only appears on failure."* Treat missing data as `notBreaching`.
- *"Alert when the application stops reporting."* Treat missing data as `breaching`.
- *"Too many notifications from related alarms."* A composite alarm. It cannot scale an Auto Scaling group.
- *"Run custom logic when an alarm fires."* A Lambda action or an EventBridge rule, not a function that polls the alarm on a schedule.
- *"Why was there only one email during a long outage?"* Actions fire on state transitions.

## Recap

- States: `OK`, `ALARM`, `INSUFFICIENT_DATA`.
- Period, N evaluation periods, M datapoints to alarm.
- Choose missing-data treatment by what silence means; the default is `missing`.
- Actions fire on state changes, except Auto Scaling; alarms also emit EventBridge events.
- Composite alarms cut noise; dashboards show, alarms tell.

## Sources

- [Alarm evaluation](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-evaluation.html)
- [Configuring how alarms treat missing data](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html)
- [Alarm actions](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-actions.html)
- [Notifying users on alarm changes](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Notify_Users_Alarm_Changes.html)
- [Alarm events and EventBridge](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch-and-eventbridge.html)
- [Composite alarms](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-combining.html)
- [CloudWatch dashboards](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Dashboards.html)
- [CloudWatch metrics concepts](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html)
