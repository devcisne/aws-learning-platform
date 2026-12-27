## Why there is a daemon

An X-Ray SDK does not call AWS itself. It writes each segment as JSON to a local process, the **X-Ray daemon**, over **UDP port 2000**. The daemon buffers the documents and uploads them to the X-Ray API in batches.

This keeps tracing out of your request path: a UDP send does not wait for an answer, and batching and calling AWS happen in another process. It also has a consequence that explains many "my traces are missing" scenarios. If no daemon is listening, or the daemon is not allowed to upload, the SDK's data never reaches X-Ray even though the application works.

The daemon also listens on **TCP port 2000**, where it acts as a proxy for the SDK's calls to fetch sampling rules. When you open ports between containers, the UDP one carries traces and the TCP one carries sampling.

### Permissions

The daemon uploads with the AWS SDK, so it needs credentials allowed to write trace data: `xray:PutTraceSegments` and `xray:PutTelemetryRecords`, both included in the managed policy `AWSXRayDaemonWriteAccess`. Where those credentials come from depends on the platform, and so does the question of who runs the daemon.

| Where | Who runs the daemon | Permissions on |
|---|---|---|
| Lambda | Lambda | Function execution role |
| Elastic Beanstalk | The platform, once enabled | Instance profile |
| EC2 | You | Instance profile |
| ECS | You, as a container | Task role |
| Local or on premises | You | Your credentials |

On ECS it is the **task role**, not the execution role: the daemon is application code running in the task, the split that the containers topic explains.

## Running it on each platform

### Amazon EC2

Install the daemon with a **user data script** so it starts when the instance launches, and give the instance profile the policy. The daemon uses the instance profile role automatically.

### Elastic Beanstalk

Where the platform provides the daemon, you do not install it. Turn on the platform option, in the console or with a configuration file in your source bundle:

```yaml
# .ebextensions/xray-daemon.config
option_settings:
  aws:elasticbeanstalk:xray:
    XRayEnabled: true
```

Add the policy to the instance profile. The version bundled with the platform may not be the newest. Some configurations have no bundled daemon, such as the Multicontainer Docker (ECS) platform. If yours lacks it, you can download the daemon from Amazon S3 and run it with an `.ebextensions` file.

### Amazon ECS

Deploy the official daemon image as a **sidecar container** beside your application, with a port mapping for UDP 2000. What the application needs depends on the network mode:

- **Bridge** mode: link the application container to the daemon container and set `AWS_XRAY_DAEMON_ADDRESS`, for example `xray-daemon:2000`, so the SDK knows where to send.
- **`awsvpc`** mode: omit the link, the host port and that variable.

By default the SDK sends to `127.0.0.1:2000`. `AWS_XRAY_DAEMON_ADDRESS` is the general way to point it anywhere else.

If you build your own image, start the daemon so that it binds to `0.0.0.0:2000` with the `-b` (UDP) and `-t` (TCP) options, or other containers cannot reach it.

### Locally

```bash
./xray -o -n us-east-2
```

`-n` sets the Region that receives the traces. `-o` is local mode: it skips looking for EC2 instance credentials. Other options change the port, limit buffer memory, set the log level and file, send through a proxy, or assume a role with `--role-arn` to upload into **another account**.

## Sending data without an SDK

Anything can send a segment to the daemon by putting a small header line before the document:

```
{"format": "json", "version": 1}
{"trace_id": "1-594aed87-ad72e26896b3f9d3a27054bb", "id": "6226467e3f845502", "start_time": 1498082657.3, "end_time": 1498082695.4, "name": "test.example.com"}
```

You can also skip the daemon and call the **`PutTraceSegments`** API directly, from code or with `aws xray put-trace-segments`. The response lists documents that were not processed, so check it rather than assuming success. A trace ID whose timestamp is too far in the past, for instance, is rejected. When the daemon is in the path, its log is where you confirm that batches were sent.

## OpenTelemetry

**OpenTelemetry** (OTel) is an open, vendor-neutral standard for producing and shipping telemetry. **AWS Distro for OpenTelemetry (ADOT)** is AWS's tested and supported distribution of it. Using ADOT with X-Ray takes two parts: an OTel **SDK** in the application and the ADOT **Collector**, which receives the data and forwards it to X-Ray or other back ends.

Choose between the two approaches by what you need:

| Need | Choose |
|---|---|
| Send to several back ends without re-instrumenting | ADOT / OpenTelemetry |
| Wide library coverage, open standard | ADOT / OpenTelemetry |
| Lambda tracing without code changes (Java, Python, Node.js) | ADOT Lambda layers |
| Single-vendor, tightly integrated, low overhead on Lambda | X-Ray SDK |

The X-Ray SDK row reflects the instrumentation guide's comparison. The newer migration guide recommends OpenTelemetry for new and existing applications, and for Lambda it recommends the **AWS Lambda Layer for OpenTelemetry** over the ADOT layer. To use that layer for tracing only, set `OTEL_AWS_APPLICATION_SIGNALS_ENABLED=false`.

The ADOT Lambda layers package what is needed to collect telemetry, but they cost something: the function needs more memory and cold starts can take longer.

### Translating from X-Ray

| X-Ray | OpenTelemetry |
|---|---|
| Segment | Server span |
| Subsegment | Non-server span |
| Annotations and metadata | Span attributes |
| Daemon | Collector |

One detail catches people who migrate: span attributes become **metadata** by default, so they are not searchable. List the keys you want to filter on in the `aws.xray.annotations` attribute to have them indexed as annotations.

OpenTelemetry propagates context with **W3C Trace Context** headers by default. To stay connected with AWS services that expect `X-Amzn-Trace-Id`, configure the **X-Ray propagator**. ADOT and some OTel SDKs can also use X-Ray sampling rules; check support for your language.

### Other routes

The **CloudWatch agent** (version 1.300025.0 or later) can collect traces from both OTel and X-Ray SDKs on EC2 instances and on-premises servers and send them to X-Ray, which saves running a separate daemon or Collector. X-Ray also has an **OTLP endpoint**, `https://xray.<region>.amazonaws.com/v1/traces`, that accepts traces over HTTP (not gRPC). Requests are authenticated with SigV4, which is recommended, or with a bearer API key for workloads that cannot use short-term credentials. A Collector sending there needs an authentication extension for one of the two.

The endpoint also needs to know where to store the spans, and there are two cases:

- Add the `x-aws-log-group` and `x-aws-log-stream` headers, and X-Ray stores the spans in that log group.
- If some services in the same traces send X-Ray segments (Lambda with active tracing, for example), enable **Transaction Search** and send spans **without** those headers, so each trace stays in one place.

When a Collector or the CloudWatch agent replaces the daemon on a host, stop the daemon first to avoid a port conflict. A Collector also needs its `awsproxy` extension for X-Ray sampling.

## How the exam asks

Scenarios describe an application that is instrumented but shows **no traces** on EC2, ECS or Beanstalk, and ask what is missing: the daemon is not running or enabled, its role cannot upload, or the SDK is sending to the wrong address. Others ask for the least operational work to get the daemon onto a platform, or how to send traces to X-Ray and another tool with one instrumentation.

Traps:

- **Permissions on the wrong role.** On ECS it is the task role; on EC2 and Beanstalk, the instance profile.
- **Installing the daemon by hand where it is provided.** Supported Beanstalk platforms have an option, and Lambda runs the daemon itself.
- **Opening TCP only.** Segments travel over UDP.
- **Expecting attributes to be searchable after migration.** By default they are metadata.
- **OpenTelemetry costs nothing.** For a latency-sensitive Lambda function that only needs X-Ray, the layer's overhead can count against it, even though AWS now recommends OpenTelemetry in general.

## Recap

- SDK to daemon: UDP 2000, then batched uploads to X-Ray.
- The daemon needs `AWSXRayDaemonWriteAccess` on the role that fits the platform.
- Beanstalk has `XRayEnabled`; ECS uses a sidecar; EC2 uses user data.
- ADOT is OpenTelemetry supported by AWS: portable, with some overhead.
- X-Ray SDKs and daemon are in maintenance mode.

## Sources

- [AWS X-Ray daemon](https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon.html)
- [Configuring the AWS X-Ray daemon](https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon-configuration.html)
- [Running the X-Ray daemon on Amazon EC2](https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon-ec2.html)
- [Running the X-Ray daemon on Amazon ECS](https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon-ecs.html)
- [Running the X-Ray daemon on AWS Elastic Beanstalk](https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon-beanstalk.html)
- [Sending trace data to AWS X-Ray](https://docs.aws.amazon.com/xray/latest/devguide/xray-api-sendingdata.html)
- [Configuring the X-Ray SDK for Node.js](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-nodejs-configuration.html)
- [Instrumenting your application for AWS X-Ray](https://docs.aws.amazon.com/xray/latest/devguide/xray-instrumenting-your-app.html)
- [Migrating from X-Ray instrumentation to OpenTelemetry instrumentation](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-migration.html)
- [AWS Distro for OpenTelemetry and AWS X-Ray](https://docs.aws.amazon.com/xray/latest/devguide/xray-services-adot.html)
- [OpenTelemetry Protocol (OTLP) Endpoint](https://docs.aws.amazon.com/xray/latest/devguide/xray-opentelemetry.html)
- [OTLP Endpoints](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-OTLPEndpoint.html)
- [AWS Lambda and AWS X-Ray (Lambda Developer Guide)](https://docs.aws.amazon.com/lambda/latest/dg/services-xray.html)
