## Why X-Ray samples

Recording every request costs money and mostly repeats itself. **Sampling** picks a representative share. The default rule records the **first request each second** and **5 percent** of the rest.

The two numbers have names. The **reservoir** is a fixed number of matching requests recorded per second; the **rate** is the percentage recorded after the reservoir is used up. The reservoir guarantees that quiet services still produce traces; the rate keeps busy ones affordable. With the default, a service receiving 100 requests in a second records about 1 plus 5 percent of the other 99, roughly 6.

## Sampling rules

You can change the default and add rules. A rule matches on properties of the request and service: service name, service type, host, HTTP method, URL path and resource ARN, with `*` and `?` wildcards. Each has a **priority** from 1 to 9999. Rules are evaluated from the **lowest number upward**, and the first match decides.

A sensible design samples according to the value of the request:

| Traffic | Priority | Reservoir | Rate |
|---|---|---|---|
| Temporary debugging of one route | 1 | 1 | 100% |
| State-changing POSTs | 100 | 10 | 10% |
| Everything else (default rule) | Last | 1 | 5% |

Health checks and background polling can be sampled very low; requests that change state or handle transactions can be traced completely.

Rules defined in the X-Ray console (also reachable in CloudWatch settings) apply **without redeploying** any code. X-Ray manages each reservoir centrally and gives each running instance a share of it, so the total stays at what you configured however many instances run. Sampling is best-effort, so observed rates only approach the configured ones. A rule can also be set to boost sampling temporarily during anomalies.

### Local rules and fallback

The SDKs can instead read rules from a JSON document in your code. Here the rate is written as a fraction and the reservoir is called `fixed_target`:

```json
{
  "version": 2,
  "rules": [
    { "description": "Player moves.", "host": "*", "http_method": "*",
      "url_path": "/api/move/*", "fixed_target": 0, "rate": 0.05 }
  ],
  "default": { "fixed_target": 1, "rate": 0.1 }
}
```

The weakness of local rules is that **each instance applies the reservoir on its own**. Ten instances record up to ten reservoir requests each second, and changing a rule means a deployment.

Per-host behaviour also appears as a fallback. If the SDK cannot fetch the central rules, because it lacks permission to call the sampling APIs or cannot reach the daemon that proxies them, it falls back to your local rules if you configured them, and otherwise to the default of one request per second and 5 percent, per host. A rule that "does nothing" often has that cause. The SDKs also have limits: they ignore rules that use request **attributes**, and can use only rules whose resource ARN is `*`.

### The decision is made once

X-Ray sampling is **parent-based**. The first service that handles a request decides, writes the decision into the tracing header, and downstream services follow it whatever their own rules say. A strict rule for service B never applies if B is only ever called by service A. To change how that workflow is sampled, put the rule on **A**, the entry point. A downstream rule matters only where no decision exists yet, for example a worker that starts a new trace.

Other services take part too: AWS AppSync and AWS Step Functions support active tracing with sampling.

## Lambda

A Lambda function has two tracing modes:

- **`Active`**: Lambda creates segments for sampled invocations and sends them. Turn it on for **every function you want traced**, whether it runs on a schedule or sits behind an API stage that already traces.
- **`PassThrough`** (the default): Lambda forwards the tracing header downstream but **sends no traces itself**, even if the header says the request is sampled.

```bash
aws lambda update-function-configuration \
  --function-name orders --tracing-config Mode=Active
```

In CloudFormation this is `TracingConfig: { Mode: Active }`, and in a SAM template `Tracing: Active`. The mode is part of the version's configuration, so you cannot change it on a published version.

The execution role needs permission to upload. The console adds it when you enable tracing; if you enable it any other way, attach `AWSXRayDaemonWriteAccess` yourself. Lambda runs the daemon for you, and if you want your own subsegments and annotations you still bundle an SDK with the function.

You **cannot configure the sampling rate** for functions. In `Active` mode, when an upstream service has already decided, Lambda follows the header; otherwise it uses one request per second plus 5 percent. So to control which invocations are traced, set the rules at the entry point, such as API Gateway.

An active trace of one function shows **two nodes** with the same name: `AWS::Lambda`, the Lambda service, which covers preparing the execution environment, and `AWS::Lambda::Function`, your function's work. A problem in the first is in the service's part; a problem in the second is in your function. A cold start shows as an initialization subsegment; the execution model itself is in the Lambda functions topic.

## API Gateway

X-Ray tracing works with **REST APIs**, with Regional, edge-optimized and private endpoints. How HTTP APIs differ is covered in the API Gateway topic.

Each **stage** is either:

- **Active**: API Gateway samples incoming requests and sends traces, using your sampling rules.
- **Passive** (default): it records a segment only when an upstream caller has already sampled the request.

```bash
aws apigateway update-stage --rest-api-id a1b2c3 --stage-name prod \
  --patch-operations op=replace,path=/tracingEnabled,value=true
```

API Gateway also adds a tracing header to incoming requests that do not have one. Enabling active tracing creates a service-linked role for API Gateway if the account lacks one. Sampling rules can target API stages, using the service name `api-name/stage` or the stage ARN, and can match on **request headers**, which API Gateway records as attributes. For an API with HTTP integrations, each distinct URL path becomes its own node, so many unique paths can push the map past its limit of 10,000 nodes.

## Queues between services

A queue breaks the request-response chain: the producer has finished before the consumer starts. X-Ray handles the SQS and Lambda case by **linking** the producer's trace to the consumer's. On the trace map the link is a **dashed edge**, and selecting it shows a histogram of **received event age**, how old messages were when consumers received them. A growing age points at consumers falling behind even when each invocation is fast.

A segment can link to up to 20 traces and a trace can hold at most 100 links, so a function that sends very many messages in one invocation can produce an incomplete trace. Lambda event source mappings for Amazon MSK, self-managed Kafka, Amazon MQ and DocumentDB are not traced.

## How the exam asks

Common stems: reduce tracing cost while still tracing every request of one important kind; change sampling without redeploying; explain why a downstream rule has no effect; trace a Lambda function that runs on a schedule; or find where time goes between a queue and its consumer.

Traps:

- **Lower numbers win.** Priority 1 is evaluated before priority 100.
- **Putting the rule on the downstream service.** The entry point decides.
- **Setting a Lambda sampling rate.** It cannot be configured on the function.
- **Assuming a sampled header is enough for Lambda.** In `PassThrough` no trace is sent.
- **Local rules across a fleet.** Reservoirs add up per instance.

## Recap

- Default: first request each second plus 5 percent; reservoir first, then rate.
- Central rules: no redeploy, reservoir shared across instances, lowest priority number first.
- The first service decides; others follow.
- Lambda needs `Active` mode and permission to send; API Gateway traces per REST stage.
- SQS to Lambda traces are linked and show event age.

## Sources

- [Configuring sampling rules](https://docs.aws.amazon.com/xray/latest/devguide/xray-console-sampling.html)
- [Configuring the X-Ray SDK for Node.js](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-nodejs-configuration.html)
- [AWS Lambda and AWS X-Ray (Lambda Developer Guide)](https://docs.aws.amazon.com/lambda/latest/dg/services-xray.html)
- [Instrumenting Python code in AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/python-tracing.html)
- [Set up AWS X-Ray with API Gateway REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-enabling-xray.html)
- [Amazon API Gateway active tracing support for AWS X-Ray](https://docs.aws.amazon.com/xray/latest/devguide/xray-services-apigateway.html)
- [Tracing event-driven applications](https://docs.aws.amazon.com/xray/latest/devguide/xray-tracelinking.html)
