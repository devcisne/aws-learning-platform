## From log lines to numbers

A **metric filter** watches the events arriving in a log group, and each time one matches its pattern, it records a number in a CloudWatch metric. You can graph that metric or put an alarm on it. Alarms themselves belong to the metrics and alarms topic.

This is how you get a metric out of an application **without changing its code**: the information is already in the logs. A metric filter counts "payment failed" events, or takes the `latency` value out of each event, as the events arrive.

A filter belongs to one log group and applies to all its streams. It has these parts:

| Part | What it says |
| --- | --- |
| Filter pattern | Which events match |
| Namespace and metric name | Where the number goes |
| Metric value | What to publish per match |
| Default value | What to report when nothing matches |

Three behaviors follow from the fact that the filter works on arriving events:

- It is **not retroactive**. Events ingested before the filter existed never produce data points. To examine the past, use Logs Insights.
- The metric does not show up until it has data points.
- Delivery is at least once, so an occasional event can be counted twice. Treat the number as a monitoring signal, not as a ledger.

Metric filters work only on **Standard** class log groups.

## Filter patterns

The same pattern syntax is used by metric filters, subscription filters, `FilterLogEvents` and Live Tail. It is a different language from Logs Insights queries. Patterns are **case-sensitive**.

### Unstructured events

| Pattern | Matches events that |
| --- | --- |
| `ERROR` | contain the term |
| `ERROR ARGUMENTS` | contain both terms |
| `?ERROR ?WARN` | contain either term |
| `ERROR -ARGUMENTS` | contain the first and not the second |
| `"INTERNAL SERVER ERROR"` | contain the exact phrase |

Quote phrases and any term with non-alphanumeric characters. Do not combine `?` terms with other terms: the `?` terms are then ignored. A regular expression goes between percent signs, as in `%timeout|refused%`, and only a subset of regex syntax is supported (no parentheses, for example).

### JSON events

For JSON, the pattern goes in braces and selects properties with `$.`:

```
{ $.level = "ERROR" }
{ $.statusCode >= 500 && $.route = "/orders*" }
{ $.errorCode NOT EXISTS }
```

You can combine conditions with `&&` and `||`, use `*` as a wildcard in values, and address array elements as `$.items[0]`. A selector that points at an object or a whole array does not match.

The difference from a term pattern matters. The pattern `ERROR` also matches an `INFO` event whose message mentions the word, while `{ $.level = "ERROR" }` tests only the level. This is one of the practical payoffs of structured logging.

### Space-delimited events

For access-log style lines, you name the positions in square brackets and put conditions on any of them:

```
[ip, id, user, timestamp, request, status_code = 4*, size]
```

Text inside quotes or brackets counts as one field. Use `...` to stand for fields you do not care to name.

Test a pattern against sample events in the console before you rely on it.

## Choosing the value

To **count** matches, publish `1`. To **measure** something, publish a value from the event: `$.latency` for JSON or `$size` for a space-delimited field.

```bash
aws logs put-metric-filter \
  --log-group-name shop-application \
  --filter-name order-latency \
  --filter-pattern '{ $.latency = * }' \
  --metric-transformations \
  metricName=OrderLatency,metricNamespace=Shop,metricValue='$.latency'
```

Matching values are aggregated and reported every minute. You can assign a unit. Choose it correctly when you create the filter, because changing it later does not take effect as you might expect. Any CloudWatch statistic, including percentiles, works on the result, except that percentiles are unavailable while the metric has negative values.

## Default values and gaps

Without a default value, a minute with no matching events reports nothing, and the metric is patchy. With a default of `0`, a minute in which **logs arrive but none match** reports zero. AWS recommends setting one.

Read the condition carefully. The default applies only when events were ingested. A minute in which the application logged **nothing at all** reports no value, whatever the default. So a zero means "running and no errors", and missing data can mean the application is silent. How alarms treat missing data is part of the alarms topic.

## Dimensions

A **dimension** splits a metric by a value taken from the event, for example error counts per route:

```bash
aws logs put-metric-filter \
  --log-group-name shop-application \
  --filter-name errors-by-route \
  --filter-pattern '{ $.level = "ERROR" }' \
  --metric-transformations \
  'metricName=Errors,metricNamespace=Shop,metricValue=1,dimensions={route=$.route}'
```

The rules are restrictive for good reason:

- Dimensions work only with **JSON and space-delimited** patterns, up to three per filter.
- A filter with dimensions **cannot have a default value**.
- Every distinct combination of name and value is a separate metric, charged as a custom metric.

Never use high-cardinality values such as request ID, user ID or IP address as dimensions. CloudWatch may disable a filter that generates 1,000 different name and value pairs over a certain time, and you pay for what it created. Keep such values as fields in the log and query them with Logs Insights.

## Metric filter or something else

| Need | Tool |
| --- | --- |
| Alarm when errors appear from now on | Metric filter |
| Count errors from last week | Logs Insights |
| Send the matching events somewhere | Subscription filter |

A metric filter keeps only numbers. It cannot tell you which order failed; go back to the log group for that. Code can also publish custom metrics itself, directly or through the embedded metric format, which the metrics topic covers. A filter is the choice when the log line already exists and the code should stay as it is, for instance with third-party software.

Masked sensitive data stays masked in what a metric filter sees. If a log group uses log transformation together with a subscription, the pattern is applied to the transformed events.

## How the exam asks

- *Be notified when a particular message appears, without code changes.* Metric filter on the log group, then an alarm on the metric.
- *The new filter shows no data for yesterday's errors.* Filters are not retroactive. Query with Logs Insights.
- *Gaps in minutes that had logs but no matches.* Set a default value, which dimensions rule out. Minutes with no logs at all stay empty.
- *Publish a number found in the log.* Metric value set to the field, such as `$.latency`, not `1`.
- *Break the metric down by customer or request.* Watch cardinality: a low-cardinality dimension is fine, a request ID is not.
- *A metric filter on an Essentials group.* Not supported.
- Trap: writing Logs Insights syntax (`filter level = "ERROR"`) as a filter pattern.

## Recap

- Metric filters turn arriving events into metric values; only Standard groups.
- Not retroactive, at-least-once.
- Term, JSON `{ }` and space-delimited `[ ]` patterns; all case-sensitive.
- Default value fills minutes with logs but no matches, never silent ones.
- Up to three dimensions, no default with them, keep cardinality low.

## Sources

- [Creating metrics from log events using filters](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/MonitoringLogData.html)
- [Filter pattern syntax](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/FilterAndPatternSyntax.html)
- [Filter pattern syntax for metric filters](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/FilterAndPatternSyntaxForMetricFilters.html)
- [Create a metric filter for a log group](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CreateMetricFilterProcedure.html)
- [Extract fields from an Apache log and assign dimensions](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/ExtractBytesExample.html)
- [Protect sensitive log data with masking](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data.html)
- [Log classes](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch_Logs_Log_Classes.html)
