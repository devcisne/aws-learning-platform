## What a metric is

A CloudWatch **metric** is a time-ordered series of data points, such as the number of errors of one function, minute by minute. AWS services push many of these for you, and your code can push its own. CloudWatch never pulls: it only holds what was sent to it.

Three things together identify a metric:

- a **namespace**, a container that keeps different applications apart (AWS services use names like `AWS/Lambda`, and there is no default namespace);
- a **metric name**, such as `Errors`;
- zero to 30 **dimensions**, which are name/value pairs such as `FunctionName=checkout`.

A metric lives only in the Region where it was created. You cannot delete it. It expires once its data has aged out, which takes up to 15 months after the last data point, and one with no new data for two weeks drops out of console search and `list-metrics`, although `get-metric-data` still reads it.

### Every dimension combination is its own metric

This is the rule that surprises people. Publish `Latency` with `Service=orders, Stage=prod`, and you have created one metric identified by both pairs. Asking for `Latency` with only `Service=orders` returns nothing for it, because CloudWatch **does not add up custom metrics across dimensions**. You can only query the combinations you actually published. (For some AWS service metrics, such as those of EC2, CloudWatch does aggregate across dimensions, and a metric math `SEARCH` expression can gather several metrics on a graph. You cannot create an alarm on a `SEARCH` expression, because it returns multiple time series.)

So decide up front which totals you will want. If you need latency per operation and also for the whole service, publish both dimension sets. The other side of the rule is cost: a dimension whose value is different on every request, such as a request ID, creates a new custom metric each time.

The same property helps in a scaled-out application. CloudWatch does not care which host sent a data point, so fifty instances publishing the same namespace, name and dimensions form one metric, and its statistics cover all requests.

## Periods and statistics

You do not read raw points from a graph or an alarm. You read a **statistic** over a **period**, the length of time each value summarizes. The default period is 60 seconds; other valid values are 1, 5, 10, 30 or any multiple of 60.

| Statistic | What it tells you |
| --- | --- |
| `Sum` | Total of the values, for counts such as errors |
| `SampleCount` | How many data points arrived |
| `Average` | `Sum` divided by `SampleCount` |
| `Minimum`, `Maximum` | The extremes in the period |
| `p99`, `p95`, ... | The value below which that share of points falls |
| `tm99` | The average after dropping the top 1% |

Choosing the wrong statistic hides the problem. An **average** latency of 120 ms is compatible with one request in a hundred taking five seconds. A **maximum** is the opposite: one freak request defines it. A **percentile** such as `p99` describes what the slow tail of your users experiences while ignoring the very worst outliers. A **trimmed mean** such as `tm99` answers a different question: what the typical experience is once the outliers are removed. `p99` is the highest of the remaining 99%; `tm99` is their average.

Percentiles and trimmed means need the raw values, and they are not available for metrics that have negative values. This matters for custom metrics that are summarized before publishing, which the next lesson covers.

Data points can carry a **unit** (`Milliseconds`, `Count`, `Bytes`). CloudWatch aggregates different units separately, so two publishers that disagree about the unit produce two separate streams.

AWS service metrics are standard resolution by default, and some arrive less often still: EC2 basic monitoring reports every 5 minutes, and detailed monitoring, which is charged, every minute. An alarm period should be at least as long as that interval.

## Retention

Old data is kept, but at a coarser grain:

| Period of the data | Available for |
| --- | --- |
| Under 60 seconds | 3 hours |
| 1 minute | 15 days |
| 5 minutes | 63 days |
| 1 hour | 455 days (15 months) |

After 15 days, one-minute data can only be read in five-minute steps, and after 63 days in one-hour steps. If you need to compare today's traffic minute by minute with a launch two months ago, CloudWatch metrics will no longer have that detail.

## Reading Lambda's metrics to find a bottleneck

Lambda publishes metrics without any code. The ones that answer most troubleshooting questions are:

| Metric | Meaning | Read it with |
| --- | --- | --- |
| `Invocations` | Times your code ran, errors included | `Sum` |
| `Errors` | Invocations ending in a function error, timeouts included | `Sum` |
| `Throttles` | Requests refused for lack of capacity | `Sum` |
| `Duration` | Time spent processing an event | `p95`, `p99`, `Average`, `Maximum` |
| `ConcurrentExecutions` | Instances busy at once | `Maximum` |

Three details decide exam questions:

- A **throttled** request counts as neither an `Invocation` nor an `Error`. A function that is rejecting half its traffic can show a perfect error rate. Look at `Throttles`.
- `Duration` does **not** include cold start time, so it can look healthy while first requests are slow.
- The timestamp of an error is when the function was **invoked**, not when it failed.

For sources that Lambda reads or queues, age and lag metrics show a backlog:

- `IteratorAge` (Kinesis, DynamoDB streams): how old the last record of a batch is when it reaches the function. Growing means the consumer is falling behind.
- `AsyncEventAge` (asynchronous invocation): the time between Lambda queuing an event and invoking the function. It rises when events are being retried because of errors or throttling, so check `Errors` and `Throttles` next.
- `AsyncEventsDropped`: events given up on without a successful run.
- `DeadLetterErrors` and `DestinationDeliveryFailures`: Lambda tried to hand an event to a dead-letter queue or destination and **could not**, for example because of permissions or size limits.

For concurrency, `ProvisionedConcurrencySpilloverInvocations` counts requests that found all provisioned concurrency busy, and a persistently low `ProvisionedConcurrencyUtilization` suggests you are paying for more than you use. Utilization is not emitted while the function is idle, which matters if you alarm on it. The settings behind these numbers are part of the Lambda functions topic.

## Metric math

A raw count rarely says whether something is wrong: 50 errors is serious out of 60 invocations and noise out of a million. **Metric math** computes a new time series from existing ones, on a graph, in a dashboard, through the `GetMetricData` API, or as the input of an alarm.

```
errors       = Sum of AWS/Lambda Errors      (id: errors)
invocations  = Sum of AWS/Lambda Invocations (id: invocations)

error_rate   = 100 * errors / invocations
```

Ids must start with a lowercase letter. In basic arithmetic a missing value in a series counts as 0, and a point that would divide by zero is dropped, so a minute with no traffic produces no error-rate value at all.

The same tool shows how close you are to a limit. Lambda's `ClaimedAccountConcurrency` is the concurrency that is not available for on-demand invocations (what unreserved functions are using, plus all reserved concurrency, plus the provisioned concurrency of functions that have no reserved concurrency). Dividing it by the quota, with the `SERVICE_QUOTA` function, gives a percentage you can watch before requests start being throttled:

```
Utilization = (ClaimedAccountConcurrency / SERVICE_QUOTA(ConcurrentExecutions)) * 100
```

This is a sketch: on a graph, the two names are replaced by the ids of the metrics you added.

API Gateway's metrics, including the `Latency` versus `IntegrationLatency` comparison, are covered in the API Gateway topic.

## How the exam asks

The stem usually describes a symptom and asks which metric or statistic reveals it.

- *"Some users report slow responses but average latency looks normal."* A percentile such as `p99`. `Average` is the trap; `Maximum` reacts to a single outlier.
- *"Requests are rejected but the Errors metric is flat."* `Throttles`.
- *"A stream consumer is falling behind."* `IteratorAge`, not `Duration`.
- *"A custom metric published with two dimensions shows no data when queried with one."* Query the exact combination, or publish the second combination too.
- *"Alert on an error rate, not a count, without changing code."* Metric math on `Errors` and `Invocations`.
- *"Cannot graph last quarter at one-minute detail."* That is the retention roll-up, not a fault.
- *"Add the request ID as a dimension to trace slow requests."* It creates a metric per request. Put identifiers in logs instead.

## Recap

- A metric is namespace + name + dimensions, per Region. Each dimension combination is separate, and custom metrics are not summed across them.
- Read a statistic over a period: `Sum` for counts, percentiles for latency tails, `Maximum` for concurrency.
- Resolution coarsens with age: 15 days at 1 minute, 63 days at 5 minutes, 15 months at 1 hour.
- Throttles are not errors, `Duration` excludes cold starts, and age metrics reveal backlogs.
- Metric math builds rates and quota percentages from existing metrics.

## Sources

- [Metrics concepts](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html)
- [CloudWatch statistics definitions](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Statistics-definitions.html)
- [Math expressions with metrics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/using-metric-math.html)
- [Types of metrics for Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html)
- [Monitoring Lambda concurrency](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-concurrency.html)
