## The settings at a glance

Lambda sets up the execution environment from your configuration, so these settings change how the function runs, not only how it is billed. The numbers are the limits stated in the documentation.

| Setting | Range | What to remember |
| --- | --- | --- |
| Memory | 128 MB to 10,240 MB, in 1-MB steps | CPU scales with it. Default and minimum is 128 MB. |
| Timeout | 1 to 1,800 seconds | Default is 3 seconds. Limits the whole Invoke phase. |
| Ephemeral storage (`/tmp`) | 512 MB to 10,240 MB | Per execution environment. |
| Environment variables | 4 KB in total | Strings, stored per function version. |
| Layers | 5 per function | Only for functions deployed as a .zip archive. |

Limits that are easy to overlook, from the quotas page:

| Limit | Value |
| --- | --- |
| Invocation payload, synchronous | 6 MB each for request and response |
| Invocation payload, asynchronous | 1 MB |
| Deployment package (.zip) | 50 MB zipped when uploaded through the API, SDKs or console (larger files go through S3); 250 MB unzipped, including layers |
| Container image | 10 GB uncompressed, including all layers |
| File descriptors | 1,024 |
| Processes and threads | 1,024 |

## Memory and CPU

You do not choose CPU directly. Lambda allocates CPU in proportion to memory, so **Memory** is the main lever for performance: at 1,769 MB a function has the equivalent of one vCPU, and more memory means proportionally more compute. That is why the documented answer to a slow CPU-bound function is to raise the memory.

The default of 128 MB is the lowest possible, suited to simple functions that, for example, transform and route events to other services. More memory can help functions that are CPU-, memory- or network-bound, and functions that use large imported libraries, layers, Amazon S3 or Amazon EFS. A function that is slow because it waits for a slow dependency does not get faster.

To pick a value:

- read the `REPORT` line Lambda writes for each invocation: `Max Memory Used` against `Memory Size` shows whether the function needs more or is over-provisioned;
- set CloudWatch alarms when memory use approaches the maximum, and watch duration for CPU-bound and I/O-bound functions;
- or use the open-source AWS Lambda Power Tuning tool, which uses Step Functions to run the function at several memory sizes. AWS Compute Optimizer can also recommend a value once you opt in (x86_64 functions only).

```bash
aws lambda update-function-configuration \
  --function-name my-function \
  --memory-size 1024
```

## Timeout

The timeout is the maximum run time of one invocation. It defaults to 3 seconds and can be raised in 1-second steps up to **1,800 seconds (30 minutes)**. A function that exceeds it is stopped and the invocation fails.

AWS raised this maximum from 900 seconds (15 minutes) on 2026-11-19. Older books, courses and practice questions, and possibly exam questions, still assume 15 minutes. Know both, and answer from the scenario.

How to choose it:

- A value close to the average duration makes unexpected timeouts likely, because duration varies with data size, processing and the speed of the services the function calls. Test with data at the upper end of what you expect.
- A service that invokes your function synchronously may stop waiting before your function times out, so raising the function timeout is not enough if the caller gives up sooner.
- With SQS as the event source, raise the queue's visibility timeout before you raise the function's timeout, and keep the function's expected run time below the visibility timeout.

## Environment variables

An environment variable is a pair of strings stored in the function's configuration. Use them to change behavior without changing code: a test function and a production function can share code and differ only in the database host or the log level.

```python
import os
import logging

logger = logging.getLogger()
logger.setLevel(os.environ.get("LOG_LEVEL", "INFO").upper())   # read once, during Init
```

```javascript
// Node.js: read once, during Init
const debugEnabled = (process.env.LOG_LEVEL ?? "info").toLowerCase() === "debug";

export const handler = async (event) => {
  if (debugEnabled) console.debug("event received", event);
  return { ok: true };
};
```

Rules to remember:

- Variables belong to a **version**. You edit them on the unpublished version, and publishing locks them in.
- Values are plain strings; Lambda does not expand or evaluate them.
- Keys start with a letter, are at least two characters, and contain only letters, numbers and underscores. Keys that Lambda **reserves** cannot be set (for example `AWS_REGION`, `AWS_LAMBDA_FUNCTION_NAME`, `_HANDLER`). The credentials the function runs with come from its execution role.
- All variables together may not exceed 4 KB.
- `update-function-configuration` **replaces** the whole set. To add one and keep the rest, send all of them.

```bash
aws lambda update-function-configuration \
  --function-name my-function \
  --environment "Variables={BUCKET=amzn-s3-demo-bucket,KEY=file.txt}"
```

### Encryption

- **At rest, always.** Lambda encrypts environment variables on the server side with an AWS KMS key. By default that is an AWS managed key that Lambda creates in your account and manages. It costs nothing and needs no KMS permissions for your users or the execution role.
- **Customer managed key (optional).** Choose it when you want control over rotation of the *key* or must follow your organization's key rules. It does not rotate or change the values you stored, and it incurs standard KMS charges. With it, only users in your account who have access to the key can view or manage the variables: configuring it needs `kms:CreateGrant` and `kms:Encrypt`, and viewing or managing the variables needs `kms:Decrypt`. A user without `Decrypt` can still manage the function but cannot see or edit its variables in the console. Set the key with `--kms-key-arn`.
- **In transit (optional).** The console's encryption helpers encrypt chosen variables on the client side. Your code must then decrypt them, and the execution role needs `kms:Decrypt`.
- **Secrets.** For database credentials, API keys or tokens, Lambda recommends AWS Secrets Manager instead of environment variables.

## Layers

A layer is a .zip archive of supplementary code or data: usually library dependencies, a custom runtime, or configuration files. Lambda extracts it into `/opt` in the execution environment. The managed runtimes include only certain runtime-specific directories under `/opt` in their search paths, so a layer's content must be packaged in those directories for your code to find it.

Reasons to use them: smaller deployment packages; dependencies separated from your logic and updated on their own; sharing across functions in the account; staying small enough for the console code editor; and pinning an SDK version, because the SDK embedded in the runtime can change without notice.

Facts to remember:

- Up to **5 layers** per function, counted in the unzipped package size limit above.
- Layers work only with **.zip** functions. A function defined as a container image packages its runtime and dependencies in the image.
- A layer has an ARN without a version. Each published **layer version** is an immutable snapshot with its own ARN, and a function must attach an exact version.
- For Go and Rust, which compile to an executable that already contains its dependencies, the documentation *recommends against* layers: they add initialization work and can lengthen cold starts.

## Ephemeral storage: `/tmp`

Every function gets a `/tmp` directory, 512 MB to 10,240 MB. It is temporary and unique to each execution environment, and Lambda encrypts it at rest with an AWS-owned key. Because it survives while an environment is reused, it works as a cache between invocations of that environment; it is not shared with other environments, and your code should check for the data before assuming it exists. More space helps with extract-transform-load jobs, large machine-learning models downloaded from S3, objects you do not want to hold in memory, and media or image processing.

```bash
aws lambda update-function-configuration \
  --function-name my-function \
  --ephemeral-storage '{"Size": 1024}'
```

## The exam angle, and the traps

- *Slow function, no code change.* Memory, because CPU follows it. Raising the timeout only lets slow code run longer.
- *Change behavior or endpoints per environment without redeploying.* Environment variables, not constants.
- *Sensitive values.* Secrets Manager rather than plain variables. A customer managed key fits "control the key" in the stem. Encryption at rest is already on by default; do not pick "enable encryption".
- *A user cannot see a function's variables.* Look for `kms:Decrypt` on the customer managed key.
- *Update call and variables.* The call replaces the set; sending one variable removes the others.
- *Shared libraries.* Layers, unless the function is a container image, or a Go or Rust function.
- *Large temporary file.* Ephemeral storage, not memory. It is not shared between concurrent environments.
- *Limits in older material.* The timeout maximum is now 30 minutes, not 15.

## Recap

- Memory sets CPU, from 128 MB to 10,240 MB. Timeout defaults to 3 s and goes up to 1,800 s.
- Variables: strings, 4 KB total, locked per version, always encrypted at rest. Customer managed key optional; Secrets Manager for secrets.
- Layers: up to 5, .zip only, exact versions. `/tmp`: per environment, 512 MB to 10,240 MB.
- Concurrency has its own lesson, and event sources and retries come later ("Lambda events and errors").

## Sources

- [Configure Lambda function memory](https://docs.aws.amazon.com/lambda/latest/dg/configuration-memory.html)
- [Configure Lambda function timeout](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html)
- [Announcing 30-minute timeout for on-demand Lambda functions](https://aws.amazon.com/blogs/compute/announcing-30-minute-timeout-for-on-demand-aws-lambda-event-functions/)
- [Working with Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html)
- [Securing Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars-encryption.html)
- [Managing Lambda dependencies with layers](https://docs.aws.amazon.com/lambda/latest/dg/chapter-layers.html)
- [Configure ephemeral storage for Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/configuration-ephemeral-storage.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Using Lambda with Amazon SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
