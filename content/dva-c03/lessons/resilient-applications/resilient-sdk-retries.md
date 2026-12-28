## Failures you should expect

An application on AWS is a set of parts that talk over a network, so some calls will fail even when your code is correct. A service may throttle you, a connection may drop, or a service may be unavailable for a moment. These are **transient** failures: the same request is likely to work shortly afterwards. Other failures are not. A request with a missing parameter, or one your role is not allowed to make, fails the same way every time.

Resilient code treats the two differently. It repeats the first kind, after a wait, and returns the second kind to the caller at once. The wait matters. Retries that arrive immediately and in large numbers consume bandwidth and add load to something that is already struggling.

## What the SDK already does

The AWS SDKs retry failed requests for you. Your code sees either a successful response or a final error, after the SDK has decided what was worth repeating.

The SDK sorts each failure into one of three groups, using the error code first and the HTTP status code if the code is not one it recognizes.

| Group | Examples | What happens |
| --- | --- | --- |
| Transient | `RequestTimeout`, `InternalError`, connection reset, `500`, `502`, `503`, `504` | Retried, short delays |
| Throttling | `ThrottlingException`, `TooManyRequestsException`, `ProvisionedThroughputExceededException`, `SlowDown` | Retried, longer delays |
| Non-retryable | `AccessDeniedException`, `ValidationException`, `ResourceNotFoundException` | Returned at once |

Two consequences are worth remembering. A `400` is not automatically final: `RequestTimeout` can arrive as a `400` and is retried, while `ValidationException`, also a `400`, is not. And a `5xx` that carries a throttling code is treated as throttling, because the error code wins.

So when your code receives `AccessDeniedException` or `ValidationException`, adding your own retry loop only repeats the failure. Fix the permission or the request.

### A note on versions

The SDK reference describes updated retry behavior that you currently have to opt into, by setting `AWS_NEW_RETRIES_2026=true`, until it becomes the default. Without it, your SDK uses the earlier behavior, which differs in backoff timing, retry quota costs and some service defaults. Everything described below is the updated behavior, including the default mode, the retry quota, the attempt counts and the DynamoDB values. Without the opt-in, these may differ. Learn the ideas (bounded attempts, growing waits, randomness, no retries for bad requests) more carefully than the figures.

## Exponential backoff and jitter

**Exponential backoff** means each wait can be about twice as long as the one before. A brief fault is retried quickly, and a longer one gets progressively more room.

Backoff alone has a weakness. Suppose 1,000 clients receive a `503` at the same moment. If they all wait exactly 50 ms, all 1,000 return together, then together again 100 ms later. This is the **thundering herd** problem. **Jitter** adds randomness so the retries spread out. The SDK uses *full jitter*: the wait is a random value between zero and the exponential ceiling.

```
delay = random(0, 1) × min(20 seconds, base × 2^retry)    # retry starts at 0
```

The base is 50 ms for transient errors and 1,000 ms for throttling, because a throttled service needs longer to recover capacity. No single delay exceeds 20 seconds. Some services send an `x-amz-retry-after` header with an error, and the SDK then uses that server-provided delay within limits.

## How many attempts

**Max attempts** counts the first request too. The default is 3, meaning one request and up to two retries. A value of 1 turns retries off. DynamoDB and DynamoDB Streams clients are the exception, with 4 attempts and a shorter 25 ms base for transient errors, to suit their low latency.

More attempts are not free. Each one adds latency for whoever is waiting, so a user-facing request usually needs few, and a background job can afford more.

You can set attempts and mode in code, in environment variables or in the shared config file:

```
# ~/.aws/config
[default]
retry_mode = standard
max_attempts = 5
```

The environment variables are `AWS_MAX_ATTEMPTS` and `AWS_RETRY_MODE`. When the same setting appears in several places, the order is: client configuration in code, then environment variable, then config file, then the SDK default. A setting in code therefore beats an environment variable, so changing the variable has no effect while the code still sets the value. The exact code syntax differs from one SDK to another.

## Retry modes and the retry quota

| Mode | Behavior | Use it when |
| --- | --- | --- |
| `standard` | Backoff with jitter plus a retry quota | Almost always (default) |
| `adaptive` | Standard plus a client-side rate limiter | One resource, frequent throttling, latency can vary |
| `legacy` | Older behavior that differs by SDK | Backward compatibility only |

The **retry quota** is a token bucket kept by the client. Each retry spends tokens and successful requests give them back. When most requests keep failing, the bucket empties and the SDK returns errors without retrying. That is deliberate: during a real outage, your application fails fast, threads and connections are freed, and the service gets less retry traffic while it recovers. In normal operation the bucket stays full and you never notice it. It never blocks the first attempt of a request.

**Adaptive mode** goes further. It watches throttling responses and slows the rate at which the client sends requests, so it can delay even the *first* attempt. The limiter is shared by everything that client instance does. If one client talks to several tables, throttling on one table slows calls to the others. Use it for a client dedicated to a single throttled resource, such as a batch job writing to one table, and not where the first request needs predictable latency. The quota and limiter live inside a client, so separate processes and hosts do not coordinate through them.

## Writing your own retries

You need your own loop for things the SDK does not cover, such as calling a third-party HTTP API. Keep the same three rules: retry only what can succeed later, wait with growing random delays, and stop.

```python
import random
import time

def call_with_backoff(operation, is_retryable, max_attempts=4, base=0.1, cap=5.0):
    for attempt in range(max_attempts):
        try:
            return operation()
        except Exception as error:
            if attempt == max_attempts - 1 or not is_retryable(error):
                raise
            time.sleep(random.uniform(0, min(cap, base * 2**attempt)))
```

Two cautions apply. First, a retried operation can run more than once: a timeout does not tell you the work failed, only that no answer arrived. The operation must be safe to repeat, which the next lesson covers. Second, do not stack retries without noticing. If this loop makes 4 attempts around an SDK call that itself makes 3, one request can produce 12 calls to the service. Choose one layer to own the retrying.

Retries also do not remove a capacity problem. If requests are throttled continuously, the answer is more capacity, a higher quota or a lower send rate. Diagnosing which limit was hit belongs to the root-cause topic.

## How the exam asks

Expect a scenario with a symptom and a constraint.

- *"Requests are throttled now and then."* Use exponential backoff with jitter, which the SDK already provides. Raise max attempts if the workload can wait.
- *"Many clients retry at the same moment."* The missing piece is **jitter**. Exponential backoff without it still synchronizes them.
- *"Retries make an outage worse."* The answer is bounded attempts, the retry quota of standard mode, or a circuit breaker (last lesson of this topic).
- *"Change the behavior without changing code."* `AWS_MAX_ATTEMPTS`, `AWS_RETRY_MODE` or the shared config file, provided the code does not set them itself.

Traps to avoid:

- Retrying `AccessDeniedException` or `ValidationException`.
- Retrying immediately, or at a fixed interval.
- Reading `max_attempts = 3` as three retries. It is three attempts.
- Choosing adaptive mode as a general default, or for a client that serves several resources or tenants.
- Treating a timeout as proof that nothing happened.

## Recap

- Retry transient and throttling errors; return the rest at once.
- Backoff grows the wait, jitter spreads clients apart.
- Max attempts includes the first request. In the updated behavior it is 3 by default and 4 for DynamoDB.
- Standard mode's retry quota makes the client fail fast during an outage.
- Code beats environment variable, which beats config file.
- A retried operation must be safe to repeat.

## Sources

- [Retry behavior](https://docs.aws.amazon.com/sdkref/latest/guide/feature-retry-behavior.html)
- [Retry with backoff pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/retry-backoff.html)
