## What tracing adds

A log tells you what one component did. A **trace** follows one request across all the components that served it, so you can answer the questions that logs from separate services make hard: which hop was slow, which dependency returned the error, and what else happened to that same request.

AWS X-Ray collects this data. Your application, and AWS services that integrate with X-Ray, send records of the work they did. X-Ray joins the records that belong to the same request and builds two views from them: a timeline for each request, and a map of the services involved. Traces can show the request and response, and also the calls your code made to AWS resources, other microservices, databases and web APIs.

## Segments and subsegments

Each compute resource reports its own work as a **segment**. A segment names the resource and records details of the request, the response and the work done, including start and end times. At a minimum it needs a name, an ID, a trace ID, a start time and either an end time or a flag saying it is still in progress.

A segment can be broken into **subsegments**, which time smaller pieces of work: a call to an AWS service, an HTTP call, an SQL query, or any block of your own code that you choose to measure. Subsegments can be nested.

A subsegment for a downstream call is the **caller's view** of that call, while a custom subsegment simply times your own code. The first kind explains a lot of what you see in a trace:

- The **downstream service**, if it is instrumented, sends its own segment. It records exactly when that service started and finished working.
- The **caller's subsegment** records the round trip, including the time the request spent travelling between the two.

So a DynamoDB call that looks slow in your subsegment includes the network and everything else between your code and the table. And when both sides report, a large difference between the two timings points at what happens between them rather than inside the callee.

### Services that send nothing

DynamoDB does not send segments, and neither does an external web API that is not instrumented. X-Ray still shows them: it generates **inferred segments** from your subsegments. If the downstream service is instrumented later, its own segment replaces the inferred one. This is why a dependency can appear on the map even though you never changed it, and also why it will not appear if the client that calls it is not instrumented, since there is then no subsegment to infer from.

### Size and long requests

A segment document can be at most 64 kB. Two features help with that and with long-running work. An application can send an **in-progress segment** when a request arrives and overwrite it with the complete one when it finishes. It can also send subsegments **separately** from their segment, which avoids the size limit and lets you record work that continues after the response has gone out.

## Traces and the tracing header

A **trace** is the set of all segments produced by one request, tied together by a **trace ID**. The first X-Ray-integrated service that receives a request creates the ID and passes it downstream in an HTTP header:

```
X-Amzn-Trace-Id: Root=1-5759e988-bd862e3fe1be46a994272793;Parent=53995c3f42cd8ad8;Sampled=1
```

| Part | Meaning |
|---|---|
| `Root` | The trace ID shared by every segment |
| `Parent` | The ID of the caller's segment or subsegment |
| `Sampled` | Whether this request is being recorded |

`Parent` is what lets X-Ray connect the two sides of a call into one tree. `Sampled` carries the decision made at the entry point so later services do not each decide again; sampling has its own lesson.

An X-Ray trace ID has three parts: the version `1`, the time of the original request as 8 hexadecimal digits, and a unique 96-bit value as 24 hexadecimal digits. Trace IDs generated in the W3C Trace Context format, which OpenTelemetry uses by default, are also accepted when written in the X-Ray layout.

A client can put this header on a request itself, including a sampling decision. If that matters, your application can strip the header from incoming requests. In the same spirit, the client IP that X-Ray records for a forwarded request comes from `X-Forwarded-For`, which can be forged, so do not treat it as proof of anything.

## Errors, faults and throttles

X-Ray uses three words precisely, and questions rely on the difference:

| Term | Meaning | HTTP status |
|---|---|---|
| **Error** | Client-side failure | 4xx |
| **Throttle** | Too many requests, a kind of error | 429 |
| **Fault** | Server-side failure | 5xx |

A 429 is also a 4xx, so a throttled request counts as an **error** as well as a **throttle**. A single incident can set several flags. If a downstream call is throttled and your application answers the user with a 500, the trace shows an error and a throttle on the downstream call and a fault in your own response. When an exception occurs while an instrumented request is being served, the SDK records its details, including the stack trace when one is available.

## The trace map

From the trace data X-Ray builds a **service graph**, a JSON document describing your services and their connections. The console draws it as the **trace map** (older material calls it the service map). Nodes are services and resources; **edges** are the calls between them, starting from the client.

The two kinds of element draw on different data. A node uses information from the service's **own segment** when there is one. An edge uses the **caller's subsegment**. For a DynamoDB table, which sends nothing, both come from your subsegment.

In the CloudWatch console, a node with problems is outlined by colour: red for faults, yellow for errors and purple for throttling. Selecting a node or an edge shows its requests, and graphs of latency, requests and faults let you narrow to a time range or a response-time range and open the matching traces. The map can also show nodes from several accounts together.

A segment's name is what the node is called, and nothing enforces that it is truthful: anything allowed to call `PutTraceSegments` can send segments under any name.

## From the map to one request

The usual investigation moves from wide to narrow:

1. On the map, find the node or edge that is coloured or slow.
2. Open its traces and pick one that shows the symptom.
3. In the trace **timeline**, follow the indented subsegments to the longest bar or the failing entry.
4. Open that entry to read its request, response, resource details, exceptions and any data you added.

Each step is answered by a different piece of data. The map tells you **where** in the system, the timeline tells you **which call**, and the exception and the resource details tell you **why**. Trace data is retained for 30 days, so an investigation of older behaviour needs something else.

## How the exam asks

Typical scenarios give a multi-service application and ask how to find which component adds latency, or which dependency produces errors. The answer is tracing with a trace map and trace timelines. Searching the logs of each service separately is the plausible distractor: logs stay useful, but they do not join the hops of one request into a picture.

Traps to watch:

- **Error versus fault.** A 4xx is an error and a 5xx is a fault; neither search stands for the other. A 429 is an error that is also a throttle, so an `error` search includes throttled requests and `throttle` isolates them.
- **"DynamoDB must have X-Ray enabled."** It sends no segments. It appears because your instrumented client records the call.
- **Subsegment time equals service time.** A caller's subsegment includes the travel time. Only the callee's own segment isolates its processing.
- **A missing node.** A dependency that is absent from the map usually means the code calling it is not instrumented or the request was not sampled, not that the call did not happen.
- **Traces as an audit record.** Sampling records only part of the traffic, and traces expire.

## Recap

- A segment is one service's work; a subsegment is a finer piece, usually the caller's view of a downstream call.
- Services that send no segments appear as inferred segments built from subsegments.
- `X-Amzn-Trace-Id` carries the trace ID, the parent ID and the sampling decision.
- Error is 4xx, throttle is 429, fault is 5xx.
- Nodes use the service's own segment when available; edges use the caller's subsegment.

## Sources

- [AWS X-Ray concepts](https://docs.aws.amazon.com/xray/latest/devguide/xray-concepts.html)
- [AWS X-Ray segment documents](https://docs.aws.amazon.com/xray/latest/devguide/xray-api-segmentdocuments.html)
- [Using the X-Ray trace map](https://docs.aws.amazon.com/xray/latest/devguide/xray-console-servicemap.html)
- [Viewing traces and trace details](https://docs.aws.amazon.com/xray/latest/devguide/xray-console-traces.html)
- [What is AWS X-Ray?](https://docs.aws.amazon.com/xray/latest/devguide/aws-xray.html)
- [Instrumenting your application for AWS X-Ray](https://docs.aws.amazon.com/xray/latest/devguide/xray-instrumenting-your-app.html)
