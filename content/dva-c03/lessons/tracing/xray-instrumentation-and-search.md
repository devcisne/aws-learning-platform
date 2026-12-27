## Three levels of instrumentation

Instrumentation is whatever makes your application emit trace data. There are three levels, and they can be combined:

- **Automatic**: no code changes, through configuration or an agent.
- **Library**: a few lines that add ready-made tracing to specific libraries, such as the AWS SDK, HTTP clients or SQL clients.
- **Manual**: your own code at each point you want recorded.

This lesson uses the AWS X-Ray SDKs, because their vocabulary is what exam questions use. Note that the X-Ray SDKs and daemon entered **maintenance mode** on 25 February 2026: they now receive security fixes only, and AWS recommends OpenTelemetry, covered in the next lesson.

An X-Ray SDK gives you three kinds of hook: interceptors for incoming HTTP requests, wrappers for AWS SDK clients, and an instrumented HTTP client for calls to other web services.

## Tracing downstream calls

In **Python**, you *patch* libraries. After patching, each call through them creates a subsegment:

```python
from aws_xray_sdk.core import patch_all

patch_all()   # boto3, requests, database drivers and other supported libraries
```

You can patch only some libraries with `patch(['botocore'])`. Libraries built on `asyncio` also need the recorder configured with the SDK's `AsyncContext`.

In **Node.js** with the AWS SDK for JavaScript v3, you wrap each client:

```js
const AWSXRay = require('aws-xray-sdk');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');

const ddb = AWSXRay.captureAWSv3Client(new DynamoDBClient({}));
```

SDK v2 has `captureAWS`, which wraps all clients, and `captureAWSClient`, which wraps one. Using both produces duplicate subsegments. v3 has no equivalent of `captureAWS`. It also records less: the table, bucket or queue name is currently missing, so the map does not get a separate node for each resource as it does with v2.

A subsegment needs an open segment to attach to. A web framework middleware or Lambda provides one. Code that runs outside any request, such as start-up code, or work moved to a new thread, has none. The Node.js SDK then logs an error and continues by default; `AWS_XRAY_CONTEXT_MISSING` can make it throw or stay silent.

## Custom subsegments

Automatic subsegments show calls that leave your process. To time your own work, or to group several calls, create a subsegment yourself. In a Lambda function, whose segment Lambda has already created:

```js
const AWSXRay = require('aws-xray-sdk');

exports.handler = async (event) =>
  AWSXRay.captureAsyncFunc('priceOrder', async (subsegment) => {
    try {
      return await priceOrder(event);   // your function
    } finally {
      subsegment.close();               // close even when the work throws
    }
  });
```

Subsegments recorded while a custom subsegment is open become its children, which is how you group the calls made inside `priceOrder`. An unclosed subsegment is an incomplete record, so close it on every path. `captureAsyncFunc` hands you the subsegment and leaves closing it to you, when the asynchronous work completes. For synchronous functions, `captureFunc` closes it for you.

## Annotations and metadata

This is the distinction the exam tests most. Both attach your own data to a segment or subsegment, and they differ in one property: **whether you can search by it**.

| | Annotations | Metadata |
|---|---|---|
| Indexed for search | Yes | No |
| Value types | String, number, Boolean | Anything JSON can hold |
| Use for | Finding and grouping traces | Context to read once found |

Annotations are limited: X-Ray indexes up to 50 per trace, and a string value can hold up to 1,000 characters. Spaces and most symbols are not allowed in keys. The segment document reference allows the underscore, while the SDK pages name the period as the only permitted symbol, so letters and digits are the safe choice. Metadata may hold objects and lists, and is bounded by the 64 kB segment document. Writing the same key twice on the same segment or subsegment overwrites the value. Metadata keys can be grouped in a namespace, which is `default` if you give none.

So choose by the question you will ask later. "Show me the traces for order 4711" needs an **annotation**. "Which line items did the order in this trace contain?" is **metadata**. Putting the payload in an annotation is impossible, since it is an object, and putting the order ID in metadata leaves you unable to search for it.

With Node.js:

```js
subsegment.addAnnotation('orderId', event.orderId);
subsegment.addMetadata('order', { items: event.items, total: event.total }, 'orders');
```

In Python the methods are `put_annotation` and `put_metadata`. Calling them on `xray_recorder` records on the current subsegment, or on the segment if none is open. Do not put objects with circular references in Python metadata, and avoid very large ones. Record selected fields, as above, rather than the whole event: an event can carry authorization headers, cookies or personal data into your traces, and a large one presses against the document limit.

### The Lambda restriction

In Lambda, the function's segment is created by Lambda and **your code cannot change it**. You cannot add annotations or metadata to it. Create a subsegment and put them there.

### User IDs

A segment also has a separate, indexed `user` field, set with `set_user` in Python or `setUser` in Node.js, and searched with the `user` keyword. It applies to segments only, and the Node.js documentation says it does not work in Lambda, where segments cannot be changed.

## Finding traces with filter expressions

A **filter expression** selects traces by what they contain. It is typed into the trace map or traces view.

| Expression | Finds |
|---|---|
| `annotation[orderId] = "4711"` | Traces with that annotation value |
| `responsetime > 5` | Slow responses |
| `user CONTAINS ""` | Traces that have a user ID |
| `http.url CONTAINS "/api/game/"` | Requests to a path |

Keywords cover status (`ok`, `error`, `throttle`, `fault`), timing and request fields, and can be combined with `AND` and `OR`. `responsetime` is the time the server took to send a response, while `duration` is the whole request including all downstream calls.

The important subtlety: a simple keyword such as `error` or `fault` looks at the trace level. If a downstream call fails but your application handles it and returns success, a search for `fault` does **not** find it. Use the `service()` or `edge()` keywords to look inside:

```
service("payments") { fault }
edge("api", "inventory") { error }
```

`service()` with no name applies to every node. Because Lambda produces two nodes with the same name, `service(id(name: "orders", type: "AWS::Lambda::Function"))` narrows to the function itself.

The same expressions work outside the console. The **`GetTraceSummaries`** API takes a filter expression and returns summaries of the matching traces, and **`BatchGetTraces`** returns full traces, including their metadata. A script that collects every trace for one order searches with the first and then reads the documents with the second.

## Groups

A **group** is a saved filter expression with a name. Traces matching it form their own service graph, and X-Ray publishes CloudWatch metrics for the number of matching traces every minute, so you can watch a slice such as slow checkout requests continuously. Alarms on metrics belong to a later topic.

Incoming traces are compared with the expression **as they are stored**. Changing the expression affects only later traces, which can leave a graph mixing the old and new definitions; delete the group and create a new one to start clean. Groups are billed by the number of retrieved traces that match.

## How the exam asks

The usual stem: a developer needs to **find traces** by a business value, such as a customer ID or order ID. The answer is an annotation plus a filter expression. A second stem asks for extra context to be stored without searching on it, which is metadata. A third asks why calls to AWS services do not appear, which is missing client instrumentation.

Traps:

- **Metadata for searchable values.** It is not indexed.
- **CloudWatch Logs for a trace search.** Logging the order ID helps log queries, not trace filtering.
- **Annotating the Lambda function segment.** It cannot be modified; use a subsegment.
- **`fault` finds every failure.** It misses handled downstream faults; use `service() { fault }`.
- **Editing a group to reclassify old traces.** Updates are not retroactive.

## Recap

- Patch libraries in Python; wrap clients in Node.js. No open segment means no subsegment.
- Annotations are indexed and searchable; metadata is not.
- In Lambda, add your data to a subsegment.
- Use `service()` and `edge()` to find problems hidden behind a successful response.
- Groups are named filters with their own graph and CloudWatch metrics.

## Sources

- [Instrumenting your application for AWS X-Ray](https://docs.aws.amazon.com/xray/latest/devguide/xray-instrumenting-your-app.html)
- [AWS X-Ray segment documents](https://docs.aws.amazon.com/xray/latest/devguide/xray-api-segmentdocuments.html)
- [Tracing AWS SDK calls with the X-Ray SDK for Node.js](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-nodejs-awssdkclients.html)
- [Patching libraries to instrument downstream calls](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-python-patching.html)
- [Generating custom subsegments with the X-Ray SDK for Node.js](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-nodejs-subsegments.html)
- [Configuring the X-Ray SDK for Node.js](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-nodejs-configuration.html)
- [Annotations and metadata (Node.js)](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-nodejs-segment.html)
- [Annotations and metadata (Python)](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-python-segment.html)
- [AWS Lambda and AWS X-Ray](https://docs.aws.amazon.com/xray/latest/devguide/xray-services-lambda.html)
- [Using filter expressions](https://docs.aws.amazon.com/xray/latest/devguide/xray-console-filters.html)
- [Configuring groups](https://docs.aws.amazon.com/xray/latest/devguide/xray-console-groups.html)
- [X-Ray SDK and Daemon Support timeline](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-daemon-timeline.html)
