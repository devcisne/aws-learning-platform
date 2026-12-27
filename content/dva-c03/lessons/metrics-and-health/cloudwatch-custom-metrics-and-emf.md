## Why publish your own metrics

AWS knows how often your function ran and how long it took. It does not know how many orders were placed, how large they were, or how often a payment provider declined a card. Those are **custom metrics**, and your code has to send them. Once they arrive you can graph them, do math on them and alarm on them like any other metric. They are charged.

There are two main ways to send them from application code:

1. call the **`PutMetricData`** API (from an SDK or the CLI);
2. write a log event in the **embedded metric format** (EMF) and let CloudWatch extract the metric from it.

AWS now recommends OpenTelemetry for publishing metrics from most new workloads. EMF stays a good fit for Lambda and other short-lived compute, where writing a structured line to standard output is the simplest path, and you will meet both `PutMetricData` and EMF in existing applications.

## PutMetricData

One call names a namespace, a metric, optional dimensions, a value, and optionally a unit and a timestamp:

```bash
aws cloudwatch put-metric-data \
  --namespace Shop \
  --metric-name OrderValue \
  --dimensions Service=checkout,PaymentMethod=card \
  --unit None \
  --value 42.50
```

The metric is created by the first call. It can take up to two minutes before its statistics can be read, and up to fifteen before it appears in `list-metrics`. The caller needs the `cloudwatch:PutMetricData` permission.

**Timestamps** may be up to two weeks in the past and two hours in the future. Without one, CloudWatch uses the time it received the point. Alarms look at the current time, so a metric sent late or with a skewed clock can leave an alarm showing `INSUFFICIENT_DATA` or make it react late.

**Cost and latency** follow from it being an API call. Every call for a custom metric is charged, and if your handler calls it in the request path, the user waits for it. Treat it like any other remote call: a failed or slow metric write should not fail the order that was already taken.

### Statistic sets: aggregating before sending

A busy service does not need one call per request. You can add up the values yourself and publish a **statistic set** of minimum, maximum, sum and sample count, for example once a minute:

```bash
aws cloudwatch put-metric-data \
  --namespace Shop --metric-name OrderValue \
  --dimensions Service=checkout,PaymentMethod=card \
  --statistic-values Sum=930,Minimum=5,Maximum=210,SampleCount=18
```

This cuts the number of calls, with a price: CloudWatch never sees the individual values, so **percentiles and trimmed means are not available** for that data. The exceptions are degenerate sets where the values are known anyway, such as a single sample, or all samples equal. If you need `p99`, send raw values.

Aggregating in memory also assumes the process lives long enough to send the total. In Lambda, where an execution environment can be frozen between invocations or retired, a running total kept between requests can be lost. Emitting per invocation is safer there.

### Zero is data

If nothing happened in a minute, an application can publish nothing, or publish `0`. The difference shows up later: publishing zero lets an alarm tell "no errors" apart from "the reporter stopped", and makes minimum and average include the quiet periods. The alarms lesson returns to missing data.

### High resolution

A custom metric is **standard resolution** (one-minute granularity) by default, or **high resolution** (one second) if you say so when publishing. High resolution allows reading periods of 1, 5, 10 or 30 seconds. Alarms can also use sub-minute periods such as 10 or 30 seconds, at a higher charge, but there are no 1 or 5 second alarms. Sub-minute data is kept for only 3 hours. Publishing more often to feed it also means more `PutMetricData` calls.

## Embedded metric format

EMF turns a log event into a metric. You write one JSON object to CloudWatch Logs. A special `_aws` member tells CloudWatch which other members are metric values and which are dimensions, and CloudWatch extracts them **asynchronously**. No setup is needed, and the writer needs `logs:PutLogEvents` rather than `cloudwatch:PutMetricData`. On Lambda, printing to standard output is enough, because that output goes to the function's log.

```python
import json
import time


def handler(event, context):
    total = sum(item["price"] * item["quantity"] for item in event["items"])
    print(json.dumps({
        "_aws": {
            "Timestamp": int(time.time() * 1000),
            "CloudWatchMetrics": [{
                "Namespace": "Shop",
                "Dimensions": [["Service", "PaymentMethod"]],
                "Metrics": [{"Name": "OrderValue", "Unit": "None"}],
            }],
        },
        "Service": "checkout",
        "PaymentMethod": event["paymentMethod"],
        "OrderValue": total,
        # Not listed as a dimension: searchable in the log, no new metric.
        "orderId": event["orderId"],
    }))
    return {"total": total}
```

Each invocation writes its own line and shares nothing with the others, so concurrent invocations cannot corrupt each other's values.

### What makes this attractive

- **No extra API call** from your code, and no metrics client to manage.
- **The context stays with the number.** The same event carries `orderId` or a request ID, so when the metric spikes you can find the exact events with CloudWatch Logs Insights (querying logs belongs to the Logs topic).
- **High-cardinality values are safe as long as they are not dimensions.** A member that no dimension set names is just a log field.

That last point is also the biggest trap. If `orderId` were added to the dimension set, EMF would create **one custom metric per order**, and you would pay for each.

### Rules the document must follow

- The log event must be **only** the JSON object. Text before or after it, such as a prefix added by a logger, breaks the format.
- `_aws` needs `CloudWatchMetrics`, and a `Timestamp` in **milliseconds**, no more than 14 days old or 2 hours ahead.
- Metric and dimension members sit at the **top level**. A nested value cannot be referenced.
- A metric value is a number or an array of up to 100 numbers. A dimension value must be a **string**.
- One event defines at most 100 metrics, a dimension set at most 30 keys, and the event at most 1 MB.
- `"StorageResolution": 1` in a metric definition makes it high resolution; the default is 60.

Several dimension sets can be listed, and each creates its own metric: `[["Service"], ["Service", "PaymentMethod"]]` gives a total per service and a breakdown, which solves the "custom metrics are not summed across dimensions" problem.

A broken document does not fail your function, because extraction happens later. If metrics do not appear, CloudWatch Logs publishes metrics in the `AWS/Logs` namespace that show parsing and validation failures.

### Delivery is at least once

Extracted metrics are delivered **at least once**, so a value can occasionally be counted twice. That is fine for monitoring. It is not a ledger: do not bill customers from a metric.

## Choosing

| Need | Fits |
| --- | --- |
| Metrics from Lambda, with the event kept for investigation | EMF |
| A script or CLI job, no log pipeline | `PutMetricData` |
| Fewer calls from a high-volume long-running process | Statistic sets |
| Percentiles | Raw values, not statistic sets |

CloudWatch Logs can also derive a metric from ordinary log lines with a **metric filter**, which needs no change to the code that writes them. Metric filters belong to the Logs topic.

## How the exam asks

- *"Emit business metrics from Lambda without adding latency or `PutMetricData` calls."* EMF. A synchronous API call in the handler is the trap.
- *"Keep the order ID with the metric, without creating a metric per order."* Put the ID in the EMF event outside the dimension sets.
- *"The custom metrics bill exploded."* A high-cardinality dimension such as a user or request ID.
- *"The function lacks `cloudwatch:PutMetricData` but still produces metrics."* EMF only needs permission to write logs.
- *"`p99` is empty for a custom metric."* It was published as statistic sets.
- *"Need to react within seconds."* A high-resolution metric and a high-resolution alarm.
- *"Logger output with a timestamp prefix produces no metrics."* The log event is not pure JSON.

## Recap

- Custom metrics come from `PutMetricData` or EMF; the custom metrics they create are charged.
- Statistic sets save calls but lose percentiles.
- Standard resolution is one minute; high resolution is one second and costs more to alarm on.
- EMF is asynchronous, needs only log permissions, and keeps the context next to the value.
- Dimensions multiply metrics. Identifiers belong in plain members.

## Sources

- [Publish custom metrics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/publishingMetrics.html)
- [Metrics concepts](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html)
- [Embedding metrics within logs](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Embedded_Metric_Format.html)
- [Specification: Embedded metric format](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Embedded_Metric_Format_Specification.html)
- [CloudWatch statistics definitions](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Statistics-definitions.html)
