## Concurrency moves the pressure

Lambda adds execution environments as requests arrive, and each handles one request at a time. That solves scaling for the function and hands the problem to whatever it calls. A thousand concurrent environments can mean a thousand database connections, or a burst that a third-party API rejects. Tuning concurrency is therefore two jobs: making sure the function gets the capacity it needs, and making sure that capacity does not overwhelm something else.

The formula and the reserved and provisioned settings are taught in the "Lambda functions" topic. This lesson is about watching concurrency and about what happens at the other end of each call.

## Watch the right concurrency metric

| Metric | Meaning | View with |
| --- | --- | --- |
| `ConcurrentExecutions` | Environments processing events now | Maximum |
| `UnreservedConcurrentExecutions` | Those using the shared pool | Maximum |
| `ClaimedAccountConcurrency` | Capacity unavailable to on-demand requests | Maximum |
| `Throttles` | Rejected requests | Sum |

`ClaimedAccountConcurrency` is the one that explains surprising throttling. It equals the unreserved executions in progress **plus everything allocated** as reserved or provisioned concurrency, used or not. With an account limit of 1,000, 600 reserved for one function and 200 provisioned for another, 800 units are claimed before a single request arrives. The other functions share 200, even though `ConcurrentExecutions` may look very low. (A function with both settings counts only its reserved amount.)

To see how close you are to the limit, graph this metric against the account quota with metric math, and alarm on the percentage:

```
(ClaimedAccountConcurrency / SERVICE_QUOTA(ConcurrentExecutions)) * 100
```

The expression is a sketch: in a CloudWatch graph each name refers to a metric you have added. If the claimed amount is near the limit, release allocations that are not used, or request a higher account quota.

## Protect what you call

Downstream services that are not serverless may not scale at the speed Lambda does. The documented approaches are:

- **Cap the function** with reserved concurrency, so it cannot open more work than the dependency accepts. Requests above the cap are throttled, so callers must handle that. Retries, backoff and jitter belong to the "SDK calls, retries and Step Functions" topic.
- **Cache** results that change rarely, in global scope or in a caching service, so that repeated requests do not reach the dependency. Do not keep user data or other sensitive information in global scope: the next invocation in that environment may belong to someone else. Caching services are the subject of "Caching and messaging", which comes later.
- **Queue** writes in Amazon SQS between the function and the resource. The queue holds the data durably while the downstream service works through it. For a function that consumes a queue, the event source mapping's maximum concurrency caps that queue alone (see "Lambda events and errors").
- **Pool** connections with a proxy, for resources that rely on long-lived connections.

The choice follows from whether the caller needs the answer now. A queue smooths a write that can happen later. It does not help a user waiting for a query result.

## Database connections and RDS Proxy

A relational database accepts a limited number of connections, and each execution environment holds its own. An application server shares one pool among many requests; an environment cannot, because it serves one request at a time and shares no memory with the others. As concurrency rises, connections multiply.

**Amazon RDS Proxy** sits between the function and the database and manages a pool of shared connections. It lets the function reach high concurrency without exhausting database connections. AWS recommends it for functions that make frequent short connections or open and close many of them, and recommends proxies for production generally. The function must be in the database's VPC, and the proxy has its own hourly charge. Database authentication uses a secret in AWS Secrets Manager, with an IAM role that Amazon RDS can assume to read it.

Keep the connection in the code outside the handler, so that warm invocations reuse it even when it points at a proxy:

```python
# Sketch: open_connection, run_query and ConnectionLost stand for your driver code.
# run_query commits or rolls back its own transaction before returning or raising.
connection = None

def lambda_handler(event, context):
    global connection
    if connection is None:
        connection = open_connection()
    try:
        return run_query(connection, event)
    except ConnectionLost:
        connection = None   # the next invocation opens a new one
        raise
```

A plain global is safe here because one environment never runs two invocations at once. The code does not retry the query itself: after a broken connection you may not know whether a write took effect, so the caller's retry should reach an idempotent operation.

## Keep connections alive, and expect them to die

Opening a connection takes several network round trips. DynamoDB requests run over HTTPS, so the first request on a new connection is slower than those that reuse it. Creating SDK clients outside the handler is what makes reuse possible, because a client created inside the handler starts over each time.

Reuse has a catch. Lambda **purges idle connections** over time, and using a purged one causes a connection error. Two habits handle it:

- enable the **keep-alive** directive of your runtime or SDK, which keeps persistent connections maintained;
- check that a connection is usable, or replace it after an error, instead of assuming that what worked on the last invocation still works.

The same applies after a SnapStart restore, where connections opened during Init are not guaranteed.

## Lowering latency on DynamoDB calls

When the time goes into calls to a table, the DynamoDB guidance offers several levers, each with a price:

| Lever | What it buys | What it costs |
| --- | --- | --- |
| Reuse connections | No setup on each request | Nothing significant |
| Eventually consistent reads | Lower cost, can be lower latency | May not reflect a recent write |
| Request hedging | Lower `p99` | Extra requests |
| Shorter timeouts with retries | Escape a slow path early | Errors if set too low |
| DAX or ElastiCache | Much faster reads | Possibly stale data |
| Global tables | Data closer to distant users | A replica per Region |

**Hedging** means sending a second equivalent request when the first is slow and taking whichever answers first. It is easier for reads. Hedged writes need timestamp ordering, so that a late request cannot overwrite a newer value.

Short timeouts cut both ways. A very low socket timeout can turn an ordinary network spike into a wave of errors, and the guidance prefers hedging to short timeouts. An application that must have the latest value cannot take the eventually consistent lever, however attractive it looks. A cache does not help it either: DAX passes strongly consistent reads through to DynamoDB and does not cache the result, and a cached item can stay out of date until it expires if something writes to the table without going through DAX.

## How the exam asks

- *A function scales and the database runs out of connections.* RDS Proxy. If the stem asks to limit how far the function scales, reserved concurrency.
- *Latency is high on the first call of each invocation to DynamoDB.* Create the client outside the handler and reuse connections.
- *Intermittent connection errors after a quiet spell.* Idle connections were purged; use keep-alive and reconnect.
- *Throttling although concurrency is low.* Check each cause: capacity claimed by reserved or provisioned concurrency elsewhere, the function's own reserved limit, the requests-per-second limit (10 times the concurrency quota, which very short functions reach first), or a burst faster than the function's scaling rate.
- *A spike of writes must not overwhelm a slow backend, and can be processed later.* An SQS queue.

Common traps:

- **Raising the Lambda concurrency limit** when the database is the constraint. It makes the overload worse.
- **A connection pool inside the function** to share connections across concurrent requests. Environments do not share memory.
- **Provisioned concurrency to protect a database.** It is not a cap.
- **Opening and closing a connection per invocation** to stay safe. It adds setup time and churn to every request.

## Recap

- Every concurrent environment has its own connections; plan for the number at peak.
- `ClaimedAccountConcurrency` shows allocated capacity that `ConcurrentExecutions` hides.
- Protect dependencies by capping, caching, queuing or pooling.
- RDS Proxy pools database connections for Lambda.
- Reuse connections with keep-alive, and be ready to replace dead ones.
- Each DynamoDB latency lever trades cost, consistency or errors.

## Sources

- [Monitoring concurrency](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-concurrency.html)
- [Understanding Lambda function scaling](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)
- [Scaling behavior for SQS event sources](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html)
- [Types of metrics for Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html)
- [Configuring provisioned concurrency](https://docs.aws.amazon.com/lambda/latest/dg/provisioned-concurrency.html)
- [Using Lambda with Amazon RDS](https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html)
- [Troubleshoot execution issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-execution.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
- [SnapStart best practices](https://docs.aws.amazon.com/lambda/latest/dg/snapstart-best-practices.html)
- [Troubleshooting latency issues in Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TroubleshootingLatency.html)
- [Lambda scaling behavior](https://docs.aws.amazon.com/lambda/latest/dg/scaling-behavior.html)
- [DAX: how it works](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.concepts.html)
- [DAX consistency models](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html)
