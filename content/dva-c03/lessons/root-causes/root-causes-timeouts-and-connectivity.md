## A timeout says who gave up

A timeout is not a diagnosis. It says that one party stopped waiting, and nothing about why the answer was late. It also does not say that the work stopped: the other side may still be running, and may finish.

So identify the timer first. A typical synchronous request has several:

| Timer | What you see when it fires |
| --- | --- |
| The function's timeout | "Task timed out after ... seconds" |
| A REST API's integration timeout | `504` (`INTEGRATION_TIMEOUT`) |
| A client or SDK read timeout | A read timeout error in the caller |

A function that exceeds its own timeout is a function error, which behind a REST API proxy integration reaches the client as `502`. A `504` means API Gateway stopped waiting first, whatever happens to the function afterwards. The integration timeout values are covered in the API Gateway topic.

### The caller that retries

The AWS CLI and SDKs retry automatically on client timeouts. If a synchronous `Invoke` of a slow function has a client read timeout **shorter** than the function's duration, the client gives up, sends the request again, and the function runs more than once while the first run is still going. The signature is duplicate side effects with no function errors.

Set the client's read timeout above the function's timeout, and keep the connection alive:

```python
import boto3
from botocore.config import Config

# For a function whose timeout is 300 seconds.
client = boto3.client("lambda", config=Config(read_timeout=310, tcp_keepalive=True))
```

Keep-alive matters on long calls because a firewall or proxy on the way can drop a connection that looks idle. The function should still be idempotent, since a lost response can always cause a repeat.

## Why a function runs out of time

A timeout value close to the average duration fails now and then, because duration varies with the amount of data and with how fast other services answer. Work through the usual causes.

### Not enough CPU or memory

Lambda allocates CPU in proportion to memory. If code is slow in Lambda but fast on your machine, **increase the memory setting**, even if the function uses only part of it. A compute-bound function needs the CPU, not the megabytes.

### Larger input than you tested

A function that takes 100 ms per record and has a 3 second timeout handles about 30 records and fails on a larger payload. The same goes for a bigger file fetched from S3, which can also exhaust memory. Test with the upper bounds of real data, set the timeout for the largest batch, and reject input above a size limit.

### Slow or failing dependencies

A downstream service that answers slowly, or not at all, often shows up as a Lambda timeout when the code does not handle its errors. Handle errors and timeouts around each call, and log which dependency failed, so that the next incident names it. Because Lambda scales quickly, it can also overwhelm a dependency that does not: cache what rarely changes, put a queue in front of writes, or use a proxy such as RDS Proxy to pool database connections.

### Initialization

The Init phase is normally limited to **10 seconds**. Functions with provisioned concurrency or SnapStart are allowed much longer. If Init times out, Lambda runs it again on the next invocation, inside that invocation's time. With a short function timeout, the retry may time out too, or leave too little time for the handler. Raise the timeout or the memory, or make initialization do less.

### A loop that never exits

A code loop with no way out ends only at the function timeout. Monitoring the timeouts is how you find it.

## Problems that build up across warm invocations

An execution environment is reused, and anything outside the handler survives between invocations. That helps with connections and hurts in two ways.

**Memory leaks.** A global list that grows, or a library that keeps intermediate results, raises memory use with every warm invocation. The pattern over time is durations that climb, then timeouts or a killed environment, then normal again after Lambda starts a fresh one. A sawtooth in the duration and error graphs points here rather than at load.

**Work that outlives the handler.** If the handler returns before asynchronous work finishes, Lambda freezes the environment, and the work resumes during a **later** invocation. You see log lines that belong to an earlier request, and data from one caller can appear in another's processing. Await everything you start:

```javascript
export const handler = async (event) => {
  // Waits for every save, including the others when one fails.
  const results = await Promise.allSettled(event.orders.map(saveOrder));
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) throw new Error(`${failed.length} saves failed`);
};
```

`saveOrder` is your own function and should be idempotent, because a failed invocation may be retried with the successful orders included. A `forEach` with an `async` callback would return at once and leave the saves running. In Node.js, a handler that exits with promises that can never settle fails with `Runtime.NodejsExit`.

## Connections from a VPC

A function attached to a VPC sends **all** outbound traffic through that VPC. If it worked before and now hangs with `connect ETIMEDOUT` or a task timeout, check the path:

- **Internet access** needs a route from the function's private subnets to a **NAT gateway** in a public subnet. Attaching the function to a public subnet gives it neither internet access nor a public IP address.
- **AWS services without the internet** need **VPC endpoints**.
- **Intermittent failures** with custom network ACLs: the subnets must allow ports 1024 to 65535 for TCP and UDP.
- **The destination** must be allowed by security groups and routes.

Adding memory or time does not fix a missing route; the call just waits longer. The Lambda functions topic explains how VPC attachment works.

File systems mounted by a function produce their own errors. `EFSMountConnectivityException` means the function could not reach the file system on the NFS port, **TCP 2049**, so check security groups and routing. `EFSMountFailureException` means the mount was refused: check permissions and that the file system and access point exist and are ready. `EFSMountTimeoutException` means the connection worked but the mount took too long; try again, and consider limiting concurrency to reduce load on the file system.

Other network errors have narrower causes. `UNKNOWNHOSTEXCEPTION` is usually DNS misconfiguration, though a function has a fixed limit on concurrent TCP connections used for DNS. `ENILimitReachedException` means the VPC reached its quota of network interfaces.

## Slow is not always the server

For DynamoDB latency, `SuccessfulRequestLatency` measures time **inside the service**, without network travel or client work. If it is low while your application sees slow calls, look on the client side; SDK latency logging shows the whole call.

Read percentiles, not only averages. A high p99 with a normal p50 means a small share of requests is slow. A higher p50 means everything got slower. Ways to reduce client-observed latency include reusing connections, since the first request pays for the handshake, using eventually consistent reads where acceptable, and caching.

Shorter timeouts with quick retries can cut tail latency, but a very low value causes failures of its own during ordinary network spikes.

## How the exam asks

The stem usually gives a change or a pattern. Match it to the timer and the cause.

- *"Times out only since it was attached to a VPC."* Routing: NAT gateway or VPC endpoint.
- *"Records appear twice; the caller has a short timeout."* SDK retries of a call that was still running.
- *"Duration rises over time, then drops back."* A leak across warm invocations.
- *"Logs from one request appear in another."* Work not awaited.
- *"Times out only for large files."* Size the timeout and memory for the largest input.

The traps:

- Raising the function timeout to fix a `504` from API Gateway.
- Raising the timeout for a function that has no route to its destination.
- Assuming that a timed-out caller means the work did not happen.
- Using provisioned concurrency for a function that is slow while running.

## Recap

- Find which party's timer fired: function, API Gateway or client.
- Client read timeouts below the function's duration cause retries and duplicates.
- Common causes: too little CPU, big input, slow dependency, Init, leaks.
- Await all work before the handler returns.
- In a VPC, a hanging call is first a routing or security rule question.
- `SuccessfulRequestLatency` excludes the network and the client.

## Sources

- [Troubleshoot configuration issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-configuration.html)
- [Troubleshoot invocation issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-invocation.html)
- [Troubleshoot execution issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-execution.html)
- [Troubleshoot networking issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-networking.html)
- [Synchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html)
- [Understanding the Lambda execution environment lifecycle](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)
- [Giving Lambda functions access to resources in a VPC](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc.html)
- [How Lambda handles errors and retries with asynchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)
- [Handling Lambda errors with an API Gateway API](https://docs.aws.amazon.com/lambda/latest/dg/services-apigateway-errors.html)
- [Gateway response types for API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/supported-gateway-response-types.html)
- [Troubleshooting latency issues in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TroubleshootingLatency.html)
