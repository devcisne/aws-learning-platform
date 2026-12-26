## What concurrency is

**Concurrency** is the number of requests your function is handling at the same moment. An execution environment handles one request at a time, so for each concurrent request Lambda needs a separate environment. When more requests arrive, Lambda creates more environments (each one running Init first) until you reach your account's concurrency limit. When a request finishes, its environment is free to take the next one, so a steady trickle needs few environments and a burst needs many.

The limit is per AWS Region and shared by every function in the account. It defaults to **1,000** concurrent executions, and you can request an increase.

### The formula

```
concurrency = average requests per second × average duration in seconds
```

- 100 requests/s at 1 s each: concurrency 100.
- 100 requests/s at 500 ms each: concurrency 50.
- 200 requests/s at 250 ms each: concurrency 50.
- 5,000 requests/s at 200 ms each: concurrency 1,000.

Concurrency is not requests per second. A faster function handles the same traffic with fewer environments. The formula is also how you size reserved and provisioned concurrency: the invocation-count and duration metrics in CloudWatch give you the two inputs.

## Throttling

When Lambda cannot serve a request it **throttles** it: the request fails with a throttling error (HTTP status 429). There are three separate causes:

1. **A concurrency limit is reached.** Either the account limit, or the function's own cap if it has reserved concurrency.
2. **The requests-per-second limit is reached.** Lambda enforces a limit of **10 times** the concurrency limit, so 10,000 requests/s by default. A function that takes 50 ms and receives 20,000 requests/s needs a concurrency of only 1,000 by the formula, yet half the requests exceed the 10,000/s limit. The fix is to raise the account limit to 2,000.
3. **The scaling rate is exceeded.** Having room under the limit does not mean Lambda can use it instantly. To avoid over-reacting to spikes, each function can add at most **1,000 execution environments every 10 seconds** (or 10,000 additional requests/s every 10 seconds). It is a function-level limit, so one function's growth does not use up another's, and unused allowance does not accumulate.

For a synchronous caller that is being throttled, the documented tolerance strategies are timeouts, retries with backoff and jitter, and provisioned concurrency. How retries work for other kinds of invocation comes later, in "Lambda events and errors".

## Reserved concurrency

Reserved concurrency sets aside part of the account's concurrency for one function. It does two things at once:

- a **guarantee**: no other function can use that portion, so the function always has room to scale to it;
- a **cap**: the function cannot go above it, and it cannot borrow from the shared unreserved pool.

The guarantee protects a critical function from its neighbors. The cap protects things downstream, such as a database that cannot take unlimited connections.

- It is free, and it counts against the account limit. Lambda keeps 100 units unreserved for functions without reserved concurrency, so with the default limit you can reserve at most 900 in total. Capacity reserved but unused is unavailable to other functions.
- Setting it to **0** throttles the function completely. It is the quick way to stop a runaway or recursive function.
- It pre-initializes nothing. Environments are created on demand, and Lambda may end an idle one, so cold starts remain possible.

```bash
aws lambda put-function-concurrency \
  --function-name my-function \
  --reserved-concurrent-executions 100
```

## Provisioned concurrency

Provisioned concurrency is a number of execution environments that Lambda **initializes ahead of time** and keeps ready. Requests that fit within that number are served by already-initialized environments, so they meet no cold start. It is aimed at interactive, latency-sensitive workloads (web and mobile back ends) where the goal is double-digit-millisecond responses. Asynchronous pipelines tolerate latency and rarely need it.

- **It costs money whether or not it is used.** It is billed continuously, and initialization is billed even for an environment that never serves a request.
- **It counts against the account limit**, even when idle, and reduces the pool other functions share. The most you can configure is the unreserved account concurrency minus 100.
- It is configured on a **published version or an alias**, never on `$LATEST`. If the caller points at a different version, it will not use the provisioned environments.
- Your initialization code runs when Lambda allocates the environments. Allocation starts after a minute or two, Lambda can allocate up to 6,000 environments per minute per function, and none can be used until the whole allocation is finished.
- It does not guarantee zero cold starts. Lambda still recycles environments (after an invocation failure, for example), and traffic above the provisioned number **spills over** to on-demand environments, which start cold.
- Where the spill-over goes depends on reserved concurrency. With none set, extra requests use the shared unreserved pool. With reserved concurrency above the provisioned number, they spill over up to the reserved number and are throttled beyond it. Provisioned concurrency can never exceed reserved concurrency, and if the provisioned amounts on a function's versions and aliases add up to the reserved amount, every invocation runs on provisioned concurrency and `$LATEST` is throttled.
- A sensible target is the typical peak plus about 10%.
- Application Auto Scaling can adjust it: **scheduled scaling** for predictable traffic, **target tracking** (for example, utilization near 70%) for unpredictable traffic.

```bash
aws lambda put-provisioned-concurrency-config \
  --function-name my-function \
  --qualifier BLUE \
  --provisioned-concurrent-executions 100
```

### Reserved or provisioned?

| | Reserved | Provisioned |
| --- | --- | --- |
| What it sets | A guaranteed share and a maximum | A number of ready environments |
| Cold starts | Possible | Avoided within the number, not after spill-over or a reset |
| Beyond the number | Throttled | Spills to on-demand, up to the reserved number if one is set |
| Cost | Free | Charged |

They combine well: provisioned concurrency for the steady baseline, and reserved concurrency as headroom and a ceiling.

## SnapStart

SnapStart **reduces** cold-start time without keeping environments running; it does not remove cold starts, because each new environment is still restored from a snapshot. When you **publish a version**, Lambda runs Init once, takes an encrypted snapshot of the memory and disk state of the initialized environment, and caches it. New environments, on the first invocation and as the function scales out, are *restored* from the snapshot instead of initialized from scratch. In the best cases startup drops from several seconds to under one, typically with no code change. It helps most when the function is invoked at scale.

- Supported managed runtimes: Java 11 and later, Python 3.12 and later, and .NET 8 and later. Node.js is not supported.
- Only for published versions and aliases that point to versions, not `$LATEST`.
- **Not compatible with provisioned concurrency** on the same version, nor with Amazon EFS, nor with ephemeral storage above 512 MB.
- **Cost:** for Java managed runtimes there is no additional charge. For the other supported runtimes the page's cost list applies: snapshot caching for every published version with SnapStart on (billed for at least 3 hours), plus a charge each time an environment is restored.
- Many environments start from one snapshot, so anything unique generated during Init (IDs, secrets, random seeds) is no longer unique. Generate it after initialization. Network connections opened in Init may not survive, and short-lived data such as temporary credentials should be refreshed in the handler.

Choose provisioned concurrency when cold-start latency requirements are strict and SnapStart cannot meet them.

## The exam angle, and the traps

- *Calculate concurrency.* Requests per second times duration in seconds. Convert milliseconds. With very short durations, check the 10x requests-per-second limit.
- *Protect a database, or cap a function's scale.* Reserved concurrency. Provisioned concurrency is not a cap.
- *Cut cold starts for an API.* Provisioned concurrency on an alias or version, or SnapStart for Java, Python or .NET when "reduce" and cost matter. Reserved concurrency does not avoid cold starts.
- *Stop a runaway function now.* Reserved concurrency of 0.
- *Throttling in a burst.* The per-function scaling rate (1,000 environments per 10 seconds) as well as the account limit.
- *Provisioned concurrency on `$LATEST`, above the reserved value, or together with SnapStart on one version.* None of these is allowed.
- *"Provisioned concurrency means no cold starts."* Not after spill-over or a reset.

## Recap

- Concurrency = requests per second × duration in seconds. Default account limit 1,000 per Region; requests per second capped at 10 times that.
- Throttling (429): a concurrency limit, the requests-per-second limit, or the scaling rate of 1,000 environments per 10 seconds per function.
- Reserved: guarantee and ceiling, free, 0 stops the function. Provisioned: ready environments on a version or alias, billed, counts against the limit, spills over.
- SnapStart: snapshot at publish, reduces cold starts, no `$LATEST`, no provisioned concurrency.

## Sources

- [Understanding Lambda function scaling](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)
- [Configuring reserved concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html)
- [Configuring provisioned concurrency](https://docs.aws.amazon.com/lambda/latest/dg/provisioned-concurrency.html)
- [Lambda scaling behavior](https://docs.aws.amazon.com/lambda/latest/dg/scaling-behavior.html)
- [Improving startup performance with SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)
- [Understanding the Lambda execution environment lifecycle](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
