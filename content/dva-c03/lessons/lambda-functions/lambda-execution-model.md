## Two models: how you write and where it runs

Lambda has two sets of rules, and it helps to keep them apart.

The **programming model** is the contract between your code and Lambda. You name an entry point, the *handler*, in the function configuration. When an event arrives, Lambda uses the runtime to put it in a form your code can use, and the runtime calls your handler with the event and some context. When the handler finishes, the runtime hands it the next event.

The **execution environment** is where that happens: a secure, isolated compute space created for your function. It gives the function its memory and a `/tmp` directory. The function's runtime, and any extensions you attach, are processes inside this environment. Lambda sizes the environment from your configuration (memory, timeout), which is why those settings are not just labels.

Everything else in this lesson follows from one fact: **an execution environment is created, used for many invocations, and later thrown away**. Code outside the handler runs once per environment. Code inside the handler runs once per event.

## The lifecycle: Init, Invoke, Shutdown

### Init

Lambda does three things:

1. starts any extensions;
2. bootstraps the runtime;
3. runs your static code, meaning everything outside the handler (imports, client creation, configuration loading).

Init ends when the runtime and every extension report that they are ready. For a normal on-demand function Init is limited to 10 seconds. If it does not finish in that time, Lambda tries again when the first invocation arrives, this time under the function's configured timeout. Functions that use provisioned concurrency or SnapStart are allowed a longer Init.

### Invoke

Lambda sends the event to the runtime and to each extension. Your **timeout** limits the whole Invoke phase: runtime plus extensions, summed. There is no independent post-invoke phase, so extension work counts against the same clock.

If the function crashes or times out, Lambda **resets** the environment. A reset behaves like a shutdown: the runtime stops and external extensions get a `Shutdown` event with the reason. If the environment is used for the next invocation, Lambda initializes the runtime and extensions again first, which means your static code runs again and everything you built outside the handler is rebuilt. This repeated Init is not reported as its own phase in the logs; it shows up as extra time inside the `Duration` of the next `REPORT` line. A reset does **not** clear `/tmp`.

### Shutdown

When Lambda is about to stop the runtime, it sends a `Shutdown` event to registered external extensions so they can clean up. If something does not answer within the limit, Lambda ends the process with `SIGKILL`.

After an invocation, Lambda does not shut the environment down at once. It keeps it for a period the documentation does not specify, so you cannot count on it. Lambda can end an environment at any time, and it terminates environments at least every few hours for runtime updates and maintenance, even for a function that is invoked all day.

## Cold starts and warm starts

When a request arrives and no suitable environment is free, Lambda must create one: download your code, start the environment, and run your Init. That whole sequence is the **cold start**. You are charged for the time, even though your handler has not started, and it adds to the latency of that invocation.

After the invocation, the environment is *frozen*. If another request arrives while it is retained, Lambda thaws it and runs only the handler. That is a **warm start**, and it is typically quicker because the environment is already set up.

Two things keep this in proportion:

- Cold starts typically affect under 1% of invocations, and last from under 100 ms to over 1 second. They are more common in development and test functions, simply because those are invoked less often.
- An environment handles **one request at a time**. While it is busy it cannot take another. If ten requests arrive together, Lambda needs up to ten environments, and each one it has to create (rather than reuse or find pre-initialized) is a cold start. A burst therefore produces many cold starts even for a function that is warm under steady traffic.

## What reuse means for your code

Reuse is an optimization you opt into by where you put code. Anything outside the handler survives between invocations in the same environment:

```python
import time
import boto3

s3 = boto3.client("s3")   # Init: runs once per execution environment
created_at = time.time()
calls = 0

def lambda_handler(event, context):
    global calls
    calls += 1            # grows for as long as this environment is reused
    return {
        "environmentAgeSeconds": round(time.time() - created_at),
        "callsInThisEnvironment": calls,
    }
```

The client is created once and used by every invocation that lands in this environment. The counter shows reuse; do not build logic on it, because a new environment starts again at zero.

The documentation lists what reuse implies:

- **Objects stay initialized.** A database connection opened outside the handler is reused instead of reopened. Add a check that the connection still exists before relying on it.
- **`/tmp` persists.** Its content survives while the environment is frozen, so it works as a transient cache for several invocations. Add code that checks whether the data is already there.
- **Unfinished background work resumes.** Callbacks or background processes your function started and did not finish continue when the environment is reused. Make sure they are done before the handler returns.
- **Do not store state or user data in the environment.** Instances come and go, and requests can be processed out of order or concurrently. Keep application state somewhere else, and do not leave data with security implications in memory or `/tmp` where a later invocation could see it.

## What makes cold starts long

The largest part of the latency before your handler runs is your own **initialization code**. It depends on the size of the package (imported libraries, dependencies and layers), how much work Init does, and how quickly the libraries and services it talks to set up connections. So the levers are mostly yours:

- import only what you need (for example, one service client instead of the entire SDK);
- split a function that has many objects and connections into smaller, specialized functions, each with less to initialize;
- load objects that only some code paths use *lazily* instead of during Init;
- when you need predictable start times, use **provisioned concurrency**: it pre-initializes execution environments, so a function with a provisioned concurrency of 6 has 6 environments ready. It is the option the documentation recommends for predictable start times. A cold-start delay can still appear if Lambda has to reset an environment.

Opening database connections during Init is often right, because every later invocation can reuse them. The caution is for things that only a rare path needs.

## The exam angle, and the traps

- *Requests after quiet periods are slow.* That is a cold start. The documented fixes are provisioned concurrency, or less package size and less Init work. A longer timeout does not shorten a cold start.
- *A client or connection is created on every invocation.* Move it outside the handler.
- *A statement about reuse.* Objects and `/tmp` persist, but nothing may be assumed to last, and a reset does not clear `/tmp`. `/tmp` is also not shared between concurrent environments.
- *Provisioned concurrency removes every cold start.* A reset can still cause one.
- *Extensions are free.* Their work runs inside the Invoke phase and counts against the timeout.

## Recap

- Init (extensions, runtime, your static code), Invoke (bounded by the timeout), Shutdown.
- Cold start: creating the environment plus Init, charged and added to latency. Warm start: a retained environment is thawed.
- One environment serves one request at a time; more concurrency means more environments.
- Outside the handler runs once per environment, inside runs per event. After a reset, outside-the-handler code runs again.
- Invocation types, retries and event sources come later, in "Lambda events and errors".

## Sources

- [How Lambda runs your code](https://docs.aws.amazon.com/lambda/latest/dg/concepts-how-lambda-runs-code.html)
- [Understanding the Lambda execution environment lifecycle](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)
- [Lambda programming model](https://docs.aws.amazon.com/lambda/latest/dg/foundation-progmodel.html)
- [Understanding Lambda function scaling](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
