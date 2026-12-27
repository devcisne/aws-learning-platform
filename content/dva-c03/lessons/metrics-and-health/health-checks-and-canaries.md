## Why health checks exist

A process can be running and still be useless: deadlocked, out of database connections, or returning errors to everyone. Infrastructure that only watches whether the process exists will keep sending it traffic. A **health check** asks the application itself, and something acts on the answer. The useful question for each check is *who runs it, from where, and what happens when it fails*.

| Check | Run from | On failure |
| --- | --- | --- |
| ECS container health check | inside the container | service replaces the task |
| Load balancer health check | the load balancer | no traffic to the target; ECS services also replace it |
| Elastic Beanstalk enhanced health | agent and service | status and events change |
| Synthetics canary | outside, on a schedule | metrics you alarm on |

## ECS container health checks

A container health check is a command in the **task definition** that runs **inside the container**. Exit code `0` means success; anything else means failure.

```json
"healthCheck": {
  "command": ["CMD-SHELL", "curl -f http://localhost:8080/health || exit 1"],
  "interval": 30,
  "timeout": 5,
  "retries": 3,
  "startPeriod": 60
}
```

- `command`: `CMD` runs arguments directly; `CMD-SHELL` runs a shell line, needed for `||` or pipes.
- `interval`: seconds between checks.
- `timeout`: how long to wait before a check counts as failed.
- `retries`: failures needed before the container is `UNHEALTHY`.
- `startPeriod`: a grace period in which failures do not count, so a slow-starting application is not killed while booting. A success during it marks the container healthy, and later failures count.

The tool the command uses must be **in the image**. A `curl` check on an image without `curl` fails every time although the application is fine.

ECS only watches health checks declared in the task definition. A `HEALTHCHECK` instruction baked into the image by a Dockerfile is **not** monitored unless the definition declares it, and the definition's settings override the image's.

A container is `HEALTHY`, `UNHEALTHY` or `UNKNOWN` (still being evaluated, no check defined, or no status available). The task's status comes from its **essential** containers that have a check: one unhealthy makes the task unhealthy, otherwise one unknown makes it unknown, and all healthy makes it healthy.

For a task in a **service**, `UNHEALTHY` leads the service to stop and replace it. A standalone task is not stopped. A service also has its own **health check grace period**, during which it ignores health checks; it is separate from `startPeriod`.

If the ECS agent loses its connection, containers keep their last reported status, so a network blip does not mark them unhealthy. A service replaces a task only if no update arrives for 12 hours.

## Load balancer health checks

A load balancer checks every target in a target group and routes only to healthy ones. In an ECS service there is a second consequence: the scheduler **replaces a task** that fails its target group health check, just as it replaces one that fails its container check. This is a different question from the container check: it tests whether the application answers **over the network**, on the path a user's request would take.

- A newly registered target must pass **one** check to be considered healthy.
- A target that became unhealthy must pass the **healthy threshold** number of consecutive checks to return. By default the interval is 30 seconds and the threshold 5, so recovery takes about 150 seconds.

Shortening the interval and threshold (for example 5 seconds and 2) speeds deployments and recovery, which makes sense only if the service starts and settles quickly.

What the path checks matters. A health endpoint should be served by your application, so that it cannot pass before the application is ready.
## Elastic Beanstalk enhanced health

With **basic** health reporting, an instance is judged mostly by load balancer and Auto Scaling checks, with metrics every five minutes. **Enhanced** health reporting adds a health agent on each instance that reads operating system metrics and web server logs and reports every 10 seconds. Beanstalk combines that with load balancer data and the state of deployments into a color, a status and **causes** that say what is wrong.

- The environment's health is published to CloudWatch every 60 seconds. `EnvironmentHealth` is free; publishing further enhanced metrics as custom metrics is charged.
- `eb health` shows the status of each instance live.
- It needs a service role and an instance profile. With a custom instance profile missing `elasticbeanstalk:PutInstanceStatistics`, the environment can show **No Data**.
- It applies a higher bar than a load balancer check, so instances that pass basic checks may not pass enhanced ones. During an operation, a web server instance must pass 12 consecutive checks over two minutes, within a command timeout that defaults to 10 minutes.
- Its default rules treat many HTTP 4xx responses as a problem. An API that returns 4xx by design can turn `Degraded` for no reason; you can configure the rules to ignore application 4xx.

Set a **health check URL**. Without one, a load balancer may consider a new instance healthy as little as 20 seconds after it can accept a TCP connection, possibly before the application can serve, and you see a burst of failed requests when scaling up. With a URL, the check does not pass until a GET request to it returns **200**.

How Beanstalk deployment policies use health is covered in the configuration and environments topic.

## Synthetic monitoring with canaries

The checks above look at one container, target or instance. A load balancer check needs no user traffic, but it does not follow the user's path through DNS and the front end. A broken DNS record, an expired configuration on the front end or a checkout button that does nothing can leave every instance "healthy". Enhanced health's request analysis needs requests to analyze, and at 3 a.m. there may be no users to reveal the problem.

A **CloudWatch Synthetics canary** is a script that runs on a schedule, as often as once a minute, and does what a customer would: call an API, load a page, click through a flow. Canaries are written in Node.js, Python or Java and run as Lambda functions in your account; the Node.js and Python runtimes can drive a headless browser. A canary checks availability and latency, can keep load times and screenshots, and can detect unwanted content changes.

Canaries publish metrics in the `CloudWatchSynthetics` namespace with a `CanaryName` dimension. They do not restart anything: put a **CloudWatch alarm** on those metrics to be told.

## Choosing the right check

- Restart a wedged container: **container health check**.
- Stop routing to a bad target: **load balancer health check**.
- Understand why an environment is degraded: **enhanced health**.
- Know whether customers can complete a journey, even with no traffic: **canary**.

They are complementary. One service can use a container check, a target group check and a canary at the same time.

Health checks prove that an instance responds, not that a release behaves well. A new version can pass them all and still return wrong answers; catching that takes alarms on application metrics.

## How the exam asks

- *"ECS should replace tasks whose application hangs."* A `healthCheck` in the task definition. A Dockerfile `HEALTHCHECK` alone is the trap.
- *"Tasks are killed while still starting."* Increase `startPeriod` or the service's health check grace period, not the interval alone.
- *"The check always fails but the application works."* The command or tool is missing in the image, or it targets the wrong port.
- *"Detect a broken user journey before customers do."* A Synthetics canary, not another instance-level check.
- *"Requests fail right after scale-out on Beanstalk."* Configure a health check URL.
- *"A Beanstalk environment degrades because of expected 404s."* Adjust the enhanced health rules.
- *"Speed up deployments of a fast-starting ECS service."* Lower the load balancer's health check interval and healthy threshold.

## Recap

- A container check runs inside the container, defined in the task definition; exit code 0 is success.
- A service replaces unhealthy tasks; a standalone task is left alone.
- Load balancer checks control routing, and an ECS service replaces tasks that fail them; new targets need one success.
- Enhanced health adds an agent, causes and faster reporting.
- Canaries test from the outside on a schedule, with or without real users.

## Sources

- [Determine Amazon ECS task health using container health checks](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/healthcheck.html)
- [Amazon ECS services](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs_services.html)
- [Optimize load balancer health check parameters for Amazon ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-healthcheck.html)
- [Elastic Beanstalk enhanced health reporting and monitoring](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/health-enhanced.html)
- [Synthetic monitoring (canaries)](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries.html)
