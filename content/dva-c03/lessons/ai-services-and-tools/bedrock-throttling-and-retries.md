## Two different reasons to be refused

When a Bedrock call is refused for load, the status code tells you which problem you have:

| Error | Meaning |
| --- | --- |
| `429 ThrottlingException` | Your account exceeded a quota |
| `503` service unavailable | The service lacks capacity right now |
| `529 overloaded_error` | Same idea, from the Anthropic Messages API |
| `500` internal failure | Server error |

The first is about **your limits**; the next two are about **the service's capacity** and are not related to your quotas. That changes the fix. A quota increase raises what you are allowed to send. It reserves no capacity, so on its own it does not stop 503 or 529 errors, which can occur even when you are far below your limit.

All of these are worth retrying, with delays. Errors such as `ValidationException` (400) or `AccessDeniedException` (403) are not: the same request fails the same way. Read the error type as well as the status, because some runtime operations also use 429 for a model that is not ready.

## How quotas count

On `bedrock-runtime`, most quotas are per model and per Region:

- **tokens per minute (TPM)**, input and output counted together;
- **requests per minute (RPM)**, for some models and not others;
- for some models, tokens per day.

There is also a **daily token cap for the whole account** in each Region, counted across all models. Switching to another model does not escape it.

A model's quota is **shared by the inference APIs**: moving traffic from `Converse` to `InvokeModel` gains nothing. It is, however, separate by how you call the model: on-demand, a geographic cross-Region profile and a global profile each have their own entry.

Not every quota can be raised. **On-demand per-model quotas are generally not adjustable, while cross-Region and global cross-Region quotas generally are.** Check Service Quotas for the exact entry before planning on an increase.

Token accounting has a part that surprises people:

1. When a request starts, **input tokens plus `maxTokens`** are deducted. If that exceeds what is left, the request is throttled.
2. When it ends, the charge is corrected to input tokens, plus tokens written to the prompt cache, plus output tokens multiplied by the model's **burndown rate**. Unused tokens are returned.

The burndown rate is 1 for many models and higher for others, so one output token can use several tokens of quota. The correction can therefore go **up as well as down**: a request that reserved 5,250 can end up charged 9,000. A lower `maxTokens` lets more requests be admitted at once, but it does not reduce what a finished answer of the same length costs in quota. Burndown affects quota, not the bill, which follows actual tokens. Tokens read from the prompt cache do not count against quota.

So an oversized `maxTokens` wastes throughput. Take 3,000 input tokens and answers of about 1,000. With `maxTokens` at 32,000, each request reserves 35,000 tokens while it runs. With 1,250, it reserves 4,250, and several times as many requests fit in the same quota at once. Look at the `OutputTokenCount` metric and set `maxTokens` a little above what you really need.

To diagnose a 429, compare the CloudWatch metrics `Invocations`, `InvocationThrottles`, `InputTokenCount` and `OutputTokenCount` with the quotas for the exact model and inference profile you call. Throttling well below the token quota usually points at another limit, such as RPM or a daily cap.

## What the SDK already does

The AWS SDKs retry throttling and transient errors for you. The behavior described here is the updated one, which until it becomes the default is enabled with `AWS_NEW_RETRIES_2026=true`; older behavior differs in timing and limits.

- **Standard mode** uses exponential backoff with jitter: each delay is random, up to a ceiling that doubles per retry and never exceeds 20 seconds. Throttling errors wait longer (base 1 second) than other transient errors (base 50 ms).
- The default is **3 attempts in total**, so one call and two retries.
- A **retry quota** stops retrying when failures are widespread, so your application fails fast instead of piling on.
- **Adaptive mode** adds a client-side rate limiter that slows requests, including first attempts, after throttling. The limiter is shared by everything the client sends, so throttling on one model would slow calls to another through the same client.

Jitter matters because clients that failed together would otherwise retry together and hit the service as one wave.

```python
import boto3
from botocore.config import Config

config = Config(
    retries={"mode": "standard", "total_max_attempts": 4},  # includes the first call
    connect_timeout=5,
    read_timeout=300,  # longer than your slowest valid generation
)
bedrock = boto3.client("bedrock-runtime", config=config)
```

You can also set `AWS_MAX_ATTEMPTS` and `AWS_RETRY_MODE`; a value set in code overrides them.

Do not wrap this in your own retry loop without thinking. Attempts multiply: 4 from the SDK inside 5 from your code is up to 20 calls for one user request, at the moment the service is struggling. Keep **one bounded retry budget**, sized to how long the caller can wait. If a response carries a `Retry-After` header and you handle retries yourself, wait at least that long.

## Beyond retries

Retries cover brief spikes. They do not fix sustained demand, and persistent retries can add to the load.

**Smooth the demand.** Limit concurrency in the client, and rate-limit by tokens rather than only by requests, since request sizes vary. Put deferrable work in a queue and let workers drain it at a steady rate. Degrade gracefully when the model cannot be reached: tell the user, or accept the request for later processing.

```python
from botocore.exceptions import ClientError

def summarize_or_defer(request):
    try:
        return summarize(request)          # calls Converse; the SDK has already retried
    except ClientError as error:
        status = error.response["ResponseMetadata"]["HTTPStatusCode"]
        if status not in (429, 503):
            raise
        enqueue_for_later(request)         # for example, an SQS queue
        return {"status": "accepted"}
```

This is safe to call again because a summary has no side effects. It would not be for a request that also charges a card.

**Ramp up.** Capacity takes time to add, so a sudden jump in traffic can cause 503s. The guidance is to increase by no more than about 50 percent every 15 minutes and hold each level until it is steady.

**Use cross-Region inference.** A cross-Region **inference profile** lets Bedrock pick the Region that processes each request. You pass the profile ID as `modelId`, with no routing fee.

| | Geographic profile | Global profile |
| --- | --- | --- |
| Where requests may run | Within one geography, such as US or EU | Any supported commercial Region |
| Choose it for | Data residency rules | No residency rule; about 10% cheaper |

It improves the odds but guarantees nothing: a popular model can be busy everywhere, so you still need backoff. Destination Regions do not have to be enabled manually in your account. Service control policies do have to permit the routing, and the rule differs: for a geographic profile, allow **all destination Regions** in the profile; for a global profile, allow requests where `aws:RequestedRegion` is **`"unspecified"`**. A list of allowed Regions alone does not cover a global profile. CloudTrail records in your source Region where a request was processed. Do not confuse these with **application inference profiles**, which you create to track usage and cost, over one Region or several.

**Pick a service tier.** You choose it per request (`serviceTier` in `Converse`), and not every model supports every tier. **Priority** costs more and is served ahead of others. **Standard** is the default. **Flex** is discounted and may take longer, for work that can wait. **Reserved** is capacity you buy for a term; traffic beyond it overflows to Standard. Priority, Standard and Flex draw on the same on-demand quota, so changing tier does not raise it. For large offline jobs there is batch inference. **Provisioned Throughput** buys dedicated capacity for predictable load, and inference profiles do not support it.

**Have a tested fallback.** Choose a second model or profile before you need it. Models differ in tool support and behavior, and its quota is separate.

## How the exam asks

- *Throttled although actual token use is modest.* `maxTokens` is too high, or a small-request workload is hitting an RPM quota.
- *`ThrottlingException` under sustained load.* Backoff with jitter and smoothing; a quota increase only if that quota is adjustable (on-demand ones generally are not, cross-Region ones generally are). Immediate retries make it worse.
- *503 errors far below quota.* Backoff, cross-Region inference, a slower ramp. A quota increase is the trap.
- *Data must stay in Europe.* A geographic profile, not a global one.
- *Cheaper processing that can wait.* Flex or batch, not Priority.

## Recap

- 429 means your quota; 503 and 529 mean capacity.
- Input plus `maxTokens` is reserved at the start of each request.
- Let the SDK retry with a bounded budget; do not stack retry loops.
- Queue, limit concurrency, ramp gradually and use inference profiles.

## Sources

- [Troubleshooting Amazon Bedrock API error codes](https://docs.aws.amazon.com/bedrock/latest/userguide/troubleshooting-api-error-codes.html)
- [bedrock-runtime quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-runtime.html)
- [Token counting and quota burndown](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-token-burndown.html)
- [Best practices for scaling throughput](https://docs.aws.amazon.com/bedrock/latest/userguide/scaling-throughput-best-practices.html)
- [Cross-Region inference](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html)
- [Inference profiles](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles.html)
- [Reserved, Standard, Priority, and Flex tiers](https://docs.aws.amazon.com/bedrock/latest/userguide/service-tiers-inference.html)
- [Retry behavior](https://docs.aws.amazon.com/sdkref/latest/guide/feature-retry-behavior.html)
