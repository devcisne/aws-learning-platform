## What you are trying to shorten

The "Lambda functions" topic explains what a cold start is: a request finds no free execution environment, so Lambda prepares one and runs your initialization code before the handler. Here the question is practical. How do you know cold starts are your problem, and which of the available remedies fits.

Keep the scale in mind. Cold starts typically affect under 1% of invocations and last from under 100 ms to over 1 second. They are more common in development and test functions, which are invoked rarely. A tail-latency problem can come from them; a problem in the median usually does not.

## Measure them

`Duration`, the Lambda metric, does **not** include cold start time. Look in the logs instead. For an on-demand function, the `REPORT` line of an invocation that had to initialize an environment carries an extra field, `Init Duration`. Counting those lines tells you how often it happens and how long it takes:

```
filter @type = "REPORT"
| stats count(*) as invocations,
    count(@initDuration) as coldStarts,
    pct(@initDuration, 99) as p99InitMs
  by bin(1h)
```

`count(field)` counts only the records that have the field, so the second column is the number of initialized environments reported.

Three log behaviors explain odd readings:

- **A failed Init** is reported in an `INIT_REPORT` record. A successful Init writes that record only for functions that use provisioned concurrency or SnapStart.
- **A suppressed Init** happens after a crash or timeout, when Lambda reinitializes the environment with the next invocation. It is not reported as a phase. The time simply appears inside the next `Duration`.
- **Proactive initialization** means Lambda can initialize an on-demand environment before any request needs it, leaving a gap between Init and the first invocation in logs and traces. Do not depend on it.

On-demand Init is limited to 10 seconds. If it does not finish, Lambda retries it with the first invocation under the function timeout. With provisioned concurrency or SnapStart the limit is 130 seconds, or the function timeout if that is higher, up to 900 seconds.

## Make Init itself cheaper

The largest contributor to the delay before your code runs is usually your own initialization code. It grows with the size of the package and its dependencies and layers, with the work done during Init, and with how long connections take to set up. These changes cost nothing to run:

- import only what you use;
- keep the deployment package and its dependencies small, and prefer libraries that load quickly;
- split a function that initializes many unrelated things into specialized functions;
- initialize objects that only some code paths need **lazily**, on first use.

Lazy loading is a trade: the caller who first takes that path pays instead. With provisioned concurrency or SnapStart the trade reverses, because Init runs before any caller is waiting. The environment variable `AWS_LAMBDA_INITIALIZATION_TYPE` says which case you are in: `on-demand`, `provisioned-concurrency`, `snap-start` or `lambda-managed-instances`. Code can choose:

```python
import os

_model = None

def get_model():
    global _model
    if _model is None:
        _model = load_report_model()   # sketch: your own slow loader
    return _model

# Load early only when no caller is waiting for Init
if os.environ.get("AWS_LAMBDA_INITIALIZATION_TYPE") in ("provisioned-concurrency", "snap-start"):
    get_model()
```

If the loader fails inside a handler, `_model` stays `None` and the next invocation tries again.

In Node.js, asynchronous work started outside the handler may not finish during Init. With ES modules, use top-level `await` so that it does; otherwise it typically runs during the first invocation and can cause errors.

```javascript
const config = await loadConfig();   // sketch: completes during Init

export const handler = async (event) => handleEvent(event, config);
```

## Provisioned concurrency: buy the Init in advance

Provisioned concurrency keeps a number of environments initialized before requests arrive. It is the documented choice for predictable start times. It costs money while configured, applies to a version or alias and never to `$LATEST`, and requests beyond the number spill over to on-demand environments. The "Lambda functions" topic covers those rules. What matters for performance is choosing the number and checking that it works.

**Size it** for the peak, not the average: peak requests per second times average duration in seconds, or the Maximum of the `ConcurrentExecutions` metric. Lambda suggests adding about 10%, so a function that usually peaks at 200 concurrent requests gets 220. Check the request rate too. The limit of 10 requests per second per unit of concurrency applies here, so with 10 provisioned, spillover starts at 10 concurrent requests **or** 100 requests per second, whichever comes first. That matters for very short functions.

**Check it** with the metrics for that version or alias:

- `ProvisionedConcurrencySpilloverInvocations` (Sum) counts invocations served by on-demand environments because all provisioned ones were busy. A high value suggests you need more.
- `ProvisionedConcurrencyUtilization` (Maximum) is the share in use. A consistently low value means you are paying for idle environments.

If cold starts continue although spillover is zero, confirm that callers invoke the alias or version that has the setting. Some delay can also remain when Lambda has to reset an environment, for example after a failed invocation.

**Let it follow demand** with Application Auto Scaling: scheduled scaling for predictable traffic, target tracking on utilization for the rest. Two behaviors limit target tracking. Its alarms use the average by default and need the load to persist, so a short sharp burst can pass without any scaling; using the Maximum statistic can react better. And the utilization metric is not emitted while the function is idle, so the alarms go to `INSUFFICIENT_DATA` and the level may not be adjusted, which can leave you paying for more than you need.

## SnapStart: restore instead of initialize

SnapStart runs Init when you publish a version, snapshots the memory and disk of the environment, and restores new environments from that snapshot. Its limits decide whether you can use it at all:

- managed runtimes Java 11 and later, Python 3.12 and later, and .NET 8 and later;
- only published versions and aliases that point to them, never `$LATEST`;
- not with provisioned concurrency, Amazon EFS, or more than 512 MB of `/tmp`;
- no additional charge for Java managed runtimes, while Python and .NET pay for snapshot caching and for each restore.

The tuning rule follows from the mechanism: **work done before the snapshot is not repeated**.

So load classes and dependencies, create SDK clients and fetch static files during Init. For work that needs to run just before the snapshot, register a runtime hook. In Python:

```python
from snapshot_restore_py import register_before_snapshot
import boto3

s3 = boto3.client("s3")

@register_before_snapshot
def fetch_model():
    with open("/tmp/model.bin", "wb") as f:
        s3.download_fileobj("amzn-s3-demo-bucket", "model.bin", f)

def lambda_handler(event, context):
    ...
```

The other side of the rule is that anything captured in the snapshot is shared by every environment restored from it:

- **Unique values** (IDs, secrets, random seeds) generated during Init are no longer unique. Generate them after restore. The `hostname` is the same too.
- **Network connections** opened during Init are not guaranteed to survive. Connections made by an AWS SDK usually resume on their own; re-establish others in the handler or in an after-restore hook. After-restore hooks are billed and must finish within 10 seconds with the runtime load.
- **Short-lived data** such as temporary credentials should be refreshed in the handler.

**Measure it** differently. A SnapStart `REPORT` line has no `Init Duration`; it has `Restore Duration` when an environment was restored, and the cold start latency is `Restore Duration` plus `Duration`. Init time appears in `INIT_REPORT`. In X-Ray there is a `Restore` subsegment instead of `Initialization`.

SnapStart helps most at scale, and rarely invoked functions might not see the same gain.

## How the exam asks

- *Consistent low latency from the first request, including at known peaks.* Provisioned concurrency, with scheduled scaling.
- *Reduce long startup of a Java, Python or .NET function without keeping environments provisioned.* SnapStart.
- *Java function, no added cost.* SnapStart, which is free for Java managed runtimes.
- *A Node.js function, or no added cost on Python or .NET.* Shrink the package and Init; move rare setup to lazy loading.
- *Cold starts persist after configuring provisioned concurrency.* The caller is using `$LATEST` or another version, traffic spills over (on concurrency or request rate), or an environment was reset.
- *Duplicate "unique" IDs after enabling SnapStart.* They were generated during Init.

Common traps:

- **Reserved concurrency** caps and guarantees capacity but initializes nothing.
- **Judging cold starts from `Duration`**, which excludes them.
- **SnapStart on Node.js**, or together with provisioned concurrency on one version.
- **A longer timeout** as a cold start fix.

## Recap

- Find cold starts through `Init Duration`, or `Restore Duration` with SnapStart.
- Shrinking packages and Init work is the free remedy.
- Size provisioned concurrency from concurrency plus about 10%, then watch spillover and utilization.
- SnapStart moves Init to publish time; uniqueness and connections need care.

## Sources

- [Understanding the Lambda execution environment lifecycle](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)
- [Configuring provisioned concurrency](https://docs.aws.amazon.com/lambda/latest/dg/provisioned-concurrency.html)
- [Monitoring concurrency](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-concurrency.html)
- [Types of metrics for Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html)
- [Improving startup performance with SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)
- [SnapStart best practices](https://docs.aws.amazon.com/lambda/latest/dg/snapstart-best-practices.html)
- [SnapStart runtime hooks](https://docs.aws.amazon.com/lambda/latest/dg/snapstart-runtime-hooks.html)
- [Monitoring for Lambda SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart-monitoring.html)
- [Node.js handler](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-handler.html)
- [Working with Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html)
- [Understanding Lambda function scaling](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)
- [Python logging](https://docs.aws.amazon.com/lambda/latest/dg/python-logging.html)
- [Logs Insights stats command](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Stats.html)
