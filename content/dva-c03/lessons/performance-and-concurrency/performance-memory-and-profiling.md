## Two questions about compute

Tuning compute comes down to two questions. **How much resource** should the code get, and **what is the code doing** with it. The first is a configuration change. The second needs measurement inside the program. Answering only the first can buy speed with money while the real waste stays in the code.

## Bound by what?

A function is limited by whatever it runs out of first, and the remedy depends on which.

| Bound by | Signs | What helps |
| --- | --- | --- |
| CPU | Long duration while computing | More memory, which brings more CPU |
| Memory | `Max Memory Used` near `Memory Size`, out-of-memory errors | More memory, or holding less at once |
| Network or I/O throughput | Long duration moving data | More memory can help |
| A slow dependency | Long duration waiting for answers | Fixing the call, not the function size |

Lambda allocates CPU in proportion to memory, so one setting moves both, with 1,769 MB equal to one vCPU (the "Lambda functions" topic covers the setting itself). This has a consequence that surprises people: a function that uses little memory can still run much faster with a larger allocation, because what it was short of was CPU. Raising memory can help code bound by CPU, network or memory. It does little for code that spends its time waiting for a slow dependency.

It also means the cheapest setting is not necessarily the smallest. You pay for both the memory configured and the time the code runs, so a larger size that finishes sooner can offset part or all of its higher rate. Measure duration and cost at several sizes instead of assuming.

## Measure before you resize

Performance testing is the documented way to choose a memory size. Test with realistic inputs, including the largest you expect, because memory use follows the data. An image function that works at 128 MB with small files can fail on a large one.

The `REPORT` line shows memory use for one invocation. To judge a whole period, query many of them. This Logs Insights query compares the allocation with the highest use observed:

```
filter @type = "REPORT"
| stats max(@memorySize / 1000 / 1000) as allocatedMB,
    max(@maxMemoryUsed / 1000 / 1000) as maxUsedMB,
    allocatedMB - maxUsedMB as overProvisionedMB
```

Read the result with care. A large gap suggests over-provisioning **for memory**, but lowering the setting also lowers CPU, so check the duration afterwards.

To search across sizes, the Lambda documentation points to the open source AWS Lambda Power Tuning tool, which runs your function at several memory allocations and measures each. It performs real calls in your account, so give it input whose side effects you can accept. AWS Compute Optimizer can also recommend a memory size once you opt in, for x86_64 functions only.

## System-level detail with Lambda Insights

The standard Lambda metrics say nothing about CPU time or memory use over time. **CloudWatch Lambda Insights** adds them. It is an extension delivered as a Lambda layer, and it writes one performance log event per invocation, from which CloudWatch extracts metrics in the `LambdaInsights` namespace.

Useful ones:

- `memory_utilization` and `used_memory_max`: how close the function gets to its limit;
- `cpu_total_time`: CPU time actually spent, which helps separate computing from waiting when you compare it with duration;
- `init_duration`: time in initialization;
- `tmp_used` and `tmp_free`: whether `/tmp` is filling up;
- `rx_bytes`, `tx_bytes` and `total_network`: how much data moves.

It also collects diagnostic information such as cold starts and worker shutdowns. It is not free: you pay for the metrics and logs, and for the execution time the extension consumes. It works on runtimes that support extensions and run on Amazon Linux 2 or Amazon Linux 2023.

## Change the processor: arm64

Lambda offers two instruction set architectures, `x86_64` and `arm64` (AWS Graviton). The documentation says arm64 functions can achieve significantly better price and performance, and suggests considering them for compute-intensive work such as video encoding and simulation.

It is not a switch you can flip blindly. The code and everything it loads must run on arm64:

- uploaded code must be built for the target architecture;
- each third-party library must provide an arm64 version, which matters for compiled extensions;
- every layer and extension must be compatible;
- a container image function needs a new image.

Compare the two under load before committing. Publishing an arm64 version and splitting traffic with a weighted alias lets you compare latency on real requests.

## Find the expensive code with profiles

When memory and architecture are settled and the function or service is still busy, the next question is which code is using the time. A **profile** answers it. A profiler records the call stacks of threads at a fixed interval, rather than every call, and the aggregated samples form a **flame graph** that shows the relative cost of each function.

Two sampling methods answer different questions:

- **CPU sampling** samples threads only while they run on the CPU. Use it to find what burns processor time.
- **Wall-clock sampling** samples every thread whether it is running or waiting. Use it for latency, where time spent blocked counts too.

A CPU profile of a slow request that mostly waits looks nearly empty. That is a finding in itself: look at the calls, not at the computation.

Memory has two profile types that are easy to confuse:

| Profile type | Records | Use it for |
| --- | --- | --- |
| Heap | Allocations still in use | Memory leaks, large live data |
| Allocations | Sampled allocations, freed or not | Garbage collection pressure |

**Amazon CloudWatch Profiles** collects and stores this data; its documentation currently describes it as a preview. Applications send profiles in OpenTelemetry format. For Java, the AWS Distro for OpenTelemetry (ADOT) agent, version 2.32.0 or later, has a built-in profiler for HotSpot JVMs on Linux. It is off by default.

The example below is for a Java process you run on a Linux host, not for a Lambda function, which the pages behind this lesson do not cover. It sends to port 4318 on the same machine, where a CloudWatch agent must be running with its OTLP endpoint turned on:

```bash
OTEL_AWS_PROFILER_ENABLED=true \
OTEL_SERVICE_NAME=orders-service \
java -javaagent:/opt/aws-opentelemetry-agent/aws-opentelemetry-agent.jar -jar app.jar
```

It samples in wall-clock mode by default; `OTEL_AWS_PROFILER_MODE=cpu` restricts it to on-CPU time, and allocation profiling is enabled separately with `OTEL_AWS_PROFILER_MEMORY_ENABLED=true`. For other languages on Linux hosts, the OpenTelemetry eBPF profiler samples from the kernel without application changes, but it runs with elevated privileges and can read the memory and environment variables of every process, where secrets often are, so run it only on hosts you control.

Combine profiles with other signals. When a metric shows a CPU spike, open the profile for the same time range. When a trace shows a slow request, look at the profile of the service that served it.

## Work the code, not only the settings

Once you know the expensive part, the usual moves are familiar from elsewhere in the course:

- move setup that every invocation repeats outside the handler, so it runs once per environment;
- cache static assets in `/tmp` or in global scope, checking that they are there before using them, and never user data or anything else security-sensitive, which a later caller's invocation could see;
- load test to choose the timeout, and study how long the function runs, because a slow dependency can raise concurrency beyond what you expect;
- when emitting custom metrics, write them in the **embedded metric format** to your logs instead of calling CloudWatch synchronously, which removes a network round trip from each invocation.

## How the exam asks

- *A CPU-heavy function is slow; fix it without changing code.* Increase memory.
- *A function runs much slower in Lambda than on a laptop.* Same answer: it might be constrained by memory or processing power.
- *Choose the most cost-effective memory size.* Measure several sizes, for example with Lambda Power Tuning; do not assume the smallest.
- *Need CPU time, network or memory metrics per function.* Lambda Insights.
- *Which line of code uses the CPU.* A profiler. A trace shows which call is slow, not which line.

Common traps:

- **Raising the timeout** to fix slowness. It only lets slow code run longer.
- **Adding concurrency settings** to speed up one invocation. Reserved concurrency changes how many run, not how fast each is.
- **Moving to arm64 without checking compiled dependencies and layers.**
- **Reading an over-provisioned memory gap as free savings**, forgetting that CPU shrinks with memory.

## Recap

- Decide whether the limit is CPU, memory or waiting before changing anything.
- Memory also sets CPU; measure duration and cost at several sizes.
- Lambda Insights adds system-level metrics through a layer, at a cost.
- arm64 can be better value if all code and dependencies support it.
- CPU profiles show processor use, wall-clock profiles include waiting, heap and allocation profiles answer different memory questions.

## Sources

- [Configure Lambda function memory](https://docs.aws.amazon.com/lambda/latest/dg/configuration-memory.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
- [Troubleshoot execution issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-execution.html)
- [Logs Insights sample queries](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-examples.html)
- [Improving startup performance with SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)
- [Lambda Insights](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Lambda-Insights.html)
- [Lambda Insights metrics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Lambda-Insights-metrics-lambda-functions.html)
- [Instruction set architecture (ARM/x86)](https://docs.aws.amazon.com/lambda/latest/dg/foundation-arch.html)
- [Profiles overview](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Profiles-overview.html)
- [Profile your application](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Profiles-publish-generate.html)
