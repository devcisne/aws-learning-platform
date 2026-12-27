## Releasing a new version

A release of an ECS service is normally two steps: register a new task definition revision that names the new image, then update the service to use it.

```bash
set -euo pipefail
ARN=$(aws ecs register-task-definition --cli-input-json file://taskdef.json \
  --query 'taskDefinition.taskDefinitionArn' --output text)

aws ecs update-service --cluster prod --service web --task-definition "$ARN"
```

This is a sketch: it assumes the cluster and service exist. Using the ARN that the registration returned means that a second pipeline run registering at the same time cannot make you deploy its revision by accident. The update call only **starts** the deployment. It can still fail afterwards, so a pipeline has to check the outcome.

How ECS moves from the old revision to the new one is the deployment strategy. This lesson covers the rolling update and the built-in blue/green and canary strategies. Deployments with CodeDeploy and pipelines are later topics.

## Rolling update

With the **rolling update** (`ECS`) deployment type, the scheduler replaces old tasks with new ones in batches. Two settings, both percentages of the desired count, bound how fast:

- **`minimumHealthyPercent`**: the fewest running, healthy tasks allowed. It is rounded **up**.
- **`maximumPercent`**: the most running tasks allowed. It is rounded **down**.

With a desired count of 4:

| Minimum / maximum | What can happen |
| --- | --- |
| 100 / 200 | start 4 new tasks first, then stop the old ones |
| 50 / 100 | stop 2, start 2, repeat; never more than 4 |
| 50 / 200 | stop some old and start new ones in the same step |

A high minimum protects capacity and needs headroom above the desired count. A low maximum saves resources and reduces capacity during the release. The scheduler must be able to stop or start **at least one** task, or the deployment is stuck: with a desired count of 2, a minimum of 75 rounds up to 2, so none can be stopped, and if the maximum also allows no third task, nothing moves. ECS reports this in a service event.

```bash
aws ecs update-service --cluster prod --service web \
  --deployment-configuration "minimumHealthyPercent=100,maximumPercent=200"
```

During a rolling update old and new versions serve traffic at the same time, so the two have to be compatible with each other and with the data they share.

## Which image do the tasks run?

By default ECS resolves the image **tag** in the task definition to an image **digest** at deployment time, and uses that digest for every task of that service revision, including ones started later by scaling or replacement. All tasks therefore run identical code. There is one exception: if establishing the digest fails three or more times, the deployment continues without resolving it, and with the circuit breaker enabled it is also failed and rolled back.

The consequence: pushing a new image under the same tag changes nothing in a running service. Running tasks keep their image, and replacements use the recorded digest. To deploy what the tag now points to, force a new deployment:

```bash
aws ecs update-service --cluster prod --service web --force-new-deployment
```

A unique tag per build, registered in a new revision, is clearer: the task definition history then says what was deployed, and going back means selecting an earlier revision. You can also put the digest in the task definition yourself, or set `versionConsistency` to `disabled` for a container to turn the resolution off.

## Detecting a failed deployment

A rolling update with a broken image would otherwise keep launching tasks that die. Two mechanisms detect this, and both can roll back to the previous service revision.

| Mechanism | Detects |
| --- | --- |
| Deployment circuit breaker | tasks that cannot start or fail health checks |
| CloudWatch deployment alarms | bad application metrics, such as error rate |

The circuit breaker works in two stages. First it counts new tasks that fail to reach `RUNNING`. Once tasks are running, it counts those replaced for failing load balancer, AWS Cloud Map or container health checks. At the failure threshold the deployment is marked `FAILED` and launches no more tasks. With **rollback** enabled, ECS returns to the most recent deployment that reached `COMPLETED`. If there is none, as on a first deployment, there is nothing to return to and the deployment stalls.

```bash
aws ecs update-service --cluster prod --service web \
  --deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true}"
```

By default the threshold is half the desired count, rounded up, never below 3 or above 200, and consecutive failures are what count. The circuit breaker is only for rolling updates. It cannot see an application that starts, passes its checks and then returns errors; that is the job of alarms. A health check that tests nothing meaningful also lets a broken release through.

You can monitor the result with the deployment state change events that ECS sends to EventBridge, including `SERVICE_DEPLOYMENT_FAILED`.

## Blue/green

A **blue/green** deployment runs the new revision (green) next to the current one (blue) and moves traffic only when you are ready.

1. Green tasks start; blue still serves all production traffic.
2. Optionally, **test traffic** is sent to green to validate it.
3. Production traffic shifts to green.
4. During the **bake time**, both keep running, so rolling back means moving traffic back.
5. Blue is terminated.

**Lifecycle hooks** run at stages of this process: a Lambda function that performs a check, or a pause that waits until you call `ContinueServiceDeployment`. That is how automated tests can gate the traffic shift.

The price is capacity: both versions run at once, which may double resource use during the release. ECS shifts the traffic for services with a load balancer, Service Connect or VPC Lattice. A service with none of these just has its tasks replaced.

## Canary

A **canary** deployment is the gradual variant: send a small percentage of production traffic to green, wait for the **canary bake time**, then send the remaining traffic all at once. A second, deployment bake time keeps blue running after that. With a load balancer, weighted target groups do the split.

A canary limits how many users a bad release reaches. It only works if the small share produces enough requests to judge, so choose the percentage and bake time with your traffic in mind, and configure CloudWatch alarms to roll back automatically. Schema changes must stay backward compatible, because both versions run side by side.

## Choosing a strategy

| Need | Strategy |
| --- | --- |
| Simplest, little extra capacity | rolling update |
| Test before any user sees it, quick switch back | blue/green |
| Try on a few real users first | canary |

## How the exam asks about this

- *"Never fall below full capacity during the release."* Minimum 100, and a maximum high enough to allow at least one whole extra task after rounding down. With 3 tasks, 125 still means 3, so the deployment is stuck.
- *"No capacity beyond the desired count."* Maximum 100, and a minimum low enough to let at least one task stop after rounding up. With 2 tasks, 75 still means 2.
- *"We pushed a new `latest` image but the service still runs old code."* Register a new revision or force a new deployment. Scaling out does not help, since new tasks use the recorded digest.
- *"Roll back automatically when the new tasks cannot start."* Circuit breaker with rollback.
- *"Roll back when the error rate rises although the tasks are healthy."* CloudWatch alarms. The circuit breaker is the trap here.
- *"Validate with test traffic before users get it."* Blue/green. A rolling update has no test-traffic stage.
- *"Expose 10% of users first."* Canary. A rolling update controls task counts, not a traffic percentage.

## Recap

- Release: new revision, then update the service; check the result.
- Rolling update: minimum rounds up, maximum rounds down, at least one task must be able to move.
- Tags are resolved to digests, so a re-pushed tag needs a new deployment.
- Circuit breaker for start and health failures; alarms for application metrics.
- Blue/green keeps the old version ready; canary shifts a small share first.

## Sources

- [Rolling update deployments](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-ecs.html)
- [How the deployment circuit breaker detects failures](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html)
- [Blue/green deployments](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-blue-green.html)
- [Canary deployments](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/canary-deployment.html)
