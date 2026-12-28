## Start from the question, not the tool

A performance problem reaches you as a symptom: "checkout is slow", "we get errors at lunchtime". Changing settings at that point is guessing. First find **where** the time or the capacity goes, then pick the fix that acts on that place. More memory does nothing for a function that waits on a slow database, and a cache does nothing for a function that is throttled before it runs.

CloudWatch gives four kinds of signal, and each answers a different question.

| Signal | Question it answers |
| --- | --- |
| Metrics | What is the overall state of the system? |
| Logs | Which discrete events happened? |
| Traces | How did one request travel through the parts? |
| Profiles | Which lines of code consume resources? |

They are most useful combined. For example, a metric shows that something is wrong and when, logs and traces narrow it to a component, and a profile, covered in the next lesson, names the code.

## Read the right statistic

A statistic summarizes many data points over a period, and the choice decides what you can see.

- **Average** is the sum divided by the count. It can hide anomalies: most requests can be fast while a minority are very slow, and the average still looks acceptable.
- **Maximum** is the single highest value, so one freak invocation can skew it.
- **Percentiles** describe the distribution. A `p99` of 2 seconds means that 99% of the values are below 2 seconds and 1% are above. It is the usual way to watch the slow tail.
- **Trimmed mean** (`tm99`) averages what is left after ignoring the top 1%. It describes the typical experience without outliers, where `p99` describes the worst one that remains.

Comparing two percentiles tells you what kind of problem you have. The DynamoDB guidance on latency puts it this way: a high `p99` with a normal `p50` (the median) suggests sporadic trouble that affects a few requests, while a `p50` that rises and stays high suggests a general degradation.

## The Lambda metrics that point at a bottleneck

Lambda publishes metrics in three groups that matter here. Each has a statistic that suits it.

| Metric | What it tells you | View with |
| --- | --- | --- |
| `Duration` | Time spent processing an event, without cold start time | Percentiles, Average, Maximum |
| `Throttles` | Requests rejected for lack of concurrency | Sum |
| `ConcurrentExecutions` | Environments processing events | Maximum |
| `Errors` | Invocations ending in a function error, including timeouts | Sum |

Two details catch people out:

- **A throttled request is not an invocation.** It counts in neither `Invocations` nor `Errors`. A dashboard with a flat error rate can sit on top of thousands of rejected requests. Look at `Throttles`.
- **`Duration` excludes cold starts.** If callers report slow requests and `Duration` looks fine at every percentile, the delay may be in initialization, or before and after your function altogether.

For functions fed by a stream, `IteratorAge` is the age of the last record in a batch when it reaches the function, so a growing value means the consumer is falling behind. For asynchronous invocations, `AsyncEventAge` rises while events are being retried because of errors or throttling.
## The REPORT line

Lambda writes a `REPORT` record for every invocation. It is the first measurement to read, because it is already there.

```
REPORT RequestId: 57f231fb-... Duration: 79.67 ms Billed Duration: 80 ms Memory Size: 128 MB Max Memory Used: 73 MB
```

Billed duration is counted in whole milliseconds, rounded up. `Max Memory Used` against `Memory Size` shows whether memory is short or over-allocated. On a cold start the line also carries `Init Duration`, which the lesson on cold starts uses.

In CloudWatch Logs Insights, these values are already discovered as fields, such as `@duration`, `@maxMemoryUsed` and `@memorySize`. This query shows how the slow tail moves over time:

```
filter @type = "REPORT"
| stats pct(@duration, 50) as p50, pct(@duration, 99) as p99, max(@duration) as slowest by bin(5m)
```

To find the individual slow requests, filter on the duration and keep the request IDs:

```
filter @type = "REPORT" and @duration > 1000
| fields @timestamp, @requestId, @duration, @logStream
| sort @duration desc
| limit 20
```

## Where did the time go?

A metric says a function is slow. It cannot say whether your code, a downstream call or the Lambda service is responsible. That is what a trace does. With **active tracing** on, Lambda sends AWS X-Ray traces for sampled requests, and each trace has two segments for the function:

- `AWS::Lambda` is the Lambda service preparing the run: scheduling, creating or unfreezing the environment, and downloading code and layers.
- `AWS::Lambda::Function` is the work your function does.

Inside the handler you can add subsegments around downstream calls with the X-Ray SDK, so a slow database query shows up as a slow subsegment instead of a slow function. Instrumentation and service maps are the subject of the "Tracing" topic, which comes later.

```bash
aws lambda update-function-configuration \
  --function-name my-function \
  --tracing-config Mode=Active
```

The execution role needs permission to upload traces. The managed policy `AWSXRayDaemonWriteAccess` grants it. X-Ray records 1 request per second and 5% of additional requests, a rate you cannot change for functions, so traces are a sample and not a list of every slow request.

## When the bottleneck is the database

For DynamoDB, the `SuccessfulRequestLatency` metric measures successful requests, and time **inside the service only**. Client-side work and network trips are not in it. So if your function's calls are slow while that metric is flat, look on the way there or in your code, for example connection setup, or the SDK automatically retrying throttled requests with backoff. To see the whole call from the client, enable latency metric logging in the AWS SDK.

Some variation is normal, especially spikes in `Maximum` and high percentiles. A sustained rise in the average or median deserves attention, and item size and result size are ordinary causes.

Throttling is a different failure from latency. A table can have spare total capacity while one partition is over its limit, a hot partition. **CloudWatch Contributor Insights for DynamoDB** shows the most accessed and most throttled keys of a table or global secondary index, so you can see whether one key is the problem. Its throttled-keys mode processes only throttling events, which keeps the cost down when you leave it on. Partition key design and the remedies are covered in the "DynamoDB" topic.

## A worked diagnosis

An API backed by a function and a table has slow responses in the evenings. A sensible order of questions:

1. **Are requests being rejected?** Check `Throttles` and `ConcurrentExecutions` (Maximum). Throttling is a capacity problem, and faster code is only part of the answer.
2. **Is the function itself slow?** Compare `p50` and `p99` of `Duration`. Both high means the normal path is slow. Only `p99` high points at something that happens sometimes.
3. **Is it initialization?** Count the `REPORT` lines with an `Init Duration` during the slow period, or `Restore Duration` if the function uses SnapStart.
4. **Is it a dependency?** Open slow traces and see which subsegment holds the time.
5. **Is it the code?** If the function is busy rather than waiting, profile it.

Each answer rules out whole families of fixes.

## How the exam asks

The stem describes a symptom and asks how to **identify** the cause, usually with a condition such as least effort or without changing code. Match the need to the signal.

- *Which component of a request is slow.* A trace, not a metric or a log search.
- *Most users are fine, some wait a long time.* A percentile such as `p99`, not the average.
- *Memory over- or under-provisioned.* The `REPORT` line, or a Logs Insights query over `@maxMemoryUsed`.
- *Which DynamoDB keys cause throttling.* Contributor Insights.
- *Users see failures but the function's error metric is flat.* Look at `Throttles`.

Common traps:

- **Alarming on the average** hides the slow tail.
- **Reading `Duration` as the full response time.** It leaves out cold start time and everything outside the function.
- **Reading a healthy `SuccessfulRequestLatency` as "DynamoDB calls are fast for my client".** It does not include the network or the client.
- **Fixing before locating.** A plausible remedy that acts on the wrong component is the usual distractor.

## Recap

- Metrics show the state, logs the events, traces the path, profiles the code.
- Percentiles show the tail; the average can hide it.
- Throttled requests appear only in `Throttles`, and `Duration` excludes cold starts.
- The `REPORT` line gives duration, memory use and, on a cold start, `Init Duration` (`Restore Duration` with SnapStart).
- X-Ray separates Lambda's own preparation from your function's work.
- DynamoDB's latency metric is service-side only; Contributor Insights finds hot keys.

## Sources

- [Types of metrics for Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html)
- [CloudWatch metrics concepts](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html)
- [CloudWatch statistics definitions](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Statistics-definitions.html)
- [Profiles overview](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Profiles-overview.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
- [Supported logs and discovered fields](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_AnalyzeLogData-discoverable-fields.html)
- [Logs Insights sample queries](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-examples.html)
- [Logs Insights stats command](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Stats.html)
- [Visualize Lambda function invocations using AWS X-Ray](https://docs.aws.amazon.com/lambda/latest/dg/services-xray.html)
- [Troubleshooting latency issues in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TroubleshootingLatency.html)
- [Synchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html)
- [Monitoring for Lambda SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart-monitoring.html)
- [DynamoDB error handling](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html)
- [Contributor Insights for DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/contributorinsights.html)
- [Key range throughput exceeded (hot partitions)](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/throttling-key-range-limit-exceeded-mitigation.html)
