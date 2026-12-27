## Two kinds of change

Beanstalk updates an environment in two different situations, and it has separate settings for each:

- an **application deployment** puts a new application version on the environment, controlled by a **deployment policy**;
- a **configuration update** that requires new instances, such as a new instance type, key pair, Auto Scaling group or VPC setting, is controlled by a **rolling update type**.

Every deployment policy trades among the same things: downtime, serving capacity, time and cost of extra instances, whether old and new code run side by side, and how easy it is to undo a failure. Read a scenario for which of these it cannot accept.

## The deployment policies

### All at once

The new version goes to every instance simultaneously. It is the simplest and needs no extra instances, but all instances are **out of service for a short time**. It fits only where a short outage is acceptable. It is the default, except that the EB CLI uses rolling for a scalable environment it creates.

### Rolling

Instances are split into batches. Each batch is detached from the load balancer, updated and reattached, and Beanstalk waits for it to be healthy before the next. No extra instances, but capacity **drops by one batch** while it is updated, and both versions serve requests during the deployment.

### Rolling with additional batch

Beanstalk first launches one **extra batch**, then rolls as above and terminates the extra batch at the end. Capacity stays full. The price is a few temporary instances; old and new versions still run side by side.

### Immutable

A full set of new instances is launched in a **separate Auto Scaling group** next to the old one. One new instance starts first; once it passes health checks, the rest follow. When all pass, they move to the original group and the old instances are terminated. New instances serve traffic beside the old ones until the old ones are terminated, so both versions are briefly live. If the new instances do not pass, Beanstalk terminates the new group and the old instances were never touched.

Capacity **doubles for a short time**, so check your EC2 instance quota. Immutable updates require **enhanced health reporting**.

### Traffic splitting

This is canary testing. Beanstalk launches a full new set of instances in a temporary Auto Scaling group, sends a set **percentage of traffic** to them for an **evaluation time**, and then shifts everything if they stay healthy. If they fail, or you abort (`AbortEnvironmentUpdate`), traffic goes back to the old instances and the new ones are terminated, without interrupting service.

It requires an **Application Load Balancer**. The number of instances in each group stays constant for the whole deployment, so account for that when choosing a long evaluation time.

## Comparing them

| Policy | Serving capacity | Failed deployment leaves |
| --- | --- | --- |
| All at once | Out of service briefly | Recover by redeploying |
| Rolling | Reduced by a batch | Mixed versions |
| Rolling with additional batch | Full | Mixed versions |
| Immutable | Full | Old instances untouched |
| Traffic splitting | Full | Old instances untouched |

Immutable and traffic splitting replace every instance, so accumulated EC2 **burst balances** are lost.

## Batch size

For the two rolling policies, the batch size is either a percentage of the instances in the Auto Scaling group or a fixed number. It is the main dial: a larger batch means fewer rounds, but plain rolling then takes more capacity out at once, and the additional-batch variant launches more temporary instances.

The same setting also governs **restarts** of the proxy and application servers. Beanstalk restarts in batches under every policy, including all at once, so a rolling restart does not take the whole environment down.

## Health checks and failures

A batch must become healthy within the **command timeout**, or the deployment fails. With basic health reporting, "healthy" means passing the load balancer health checks. If no health check URL is set, an instance passes as soon as it accepts a TCP connection, so configure a URL that returns `200 OK` only when the application works. With enhanced health, Beanstalk also looks at the results of incoming requests.

A rolling deployment that fails after some batches succeeded leaves those on the **new** version and the others on the old one. To recover, deploy a fixed or known good version. Instances you terminate are replaced with the last successfully deployed version.

Two settings loosen the rules: **Healthy threshold** accepts a lower status such as `Warning`, and **Ignore health check** continues despite unhealthy batches. Neither makes the application healthier.

## Setting the policy

Deployment options are in the `aws:elasticbeanstalk:command` namespace, with traffic splitting's extra ones in `aws:elasticbeanstalk:trafficsplitting`.

```yaml
# .ebextensions/deploy.config
option_settings:
  aws:elasticbeanstalk:command:
    DeploymentPolicy: TrafficSplitting
  aws:elasticbeanstalk:trafficsplitting:
    NewVersionPercent: "15"
    EvaluationTime: "10"
```

The values are `AllAtOnce`, `Rolling`, `RollingWithAdditionalBatch`, `Immutable` and `TrafficSplitting`. Rolling policies also take `BatchSizeType` (`Percentage` or `Fixed`) and `BatchSize`. Remember the precedence rules from the previous lesson: a recommended value set by the console or EB CLI overrides this file until you remove it.

## Configuration updates

When a settings change needs new instances, you choose how to replace them.

- **Rolling based on health** or **on time**: instances are **terminated and replaced** a batch at a time, so capacity drops by a batch. Time-based waits a set pause between batches; health-based waits for health. A health-based batch that is not healthy within the timeout (30 minutes by default) cancels the update.
- **Immutable**: new instances in a temporary group, as above.

The options are in `aws:autoscaling:updatepolicy:rollingupdate`. Both the console and the EB CLI set `RollingUpdateType` and `RollingUpdateEnabled` as recommended values, so remove those from the environment first, or this file's values are overridden:

```yaml
option_settings:
  aws:autoscaling:updatepolicy:rollingupdate:
    RollingUpdateEnabled: true
    RollingUpdateType: Health
    MaxBatchSize: 2
    MinInstancesInService: 2
    Timeout: PT45M
```

Undoing a failure differs. A failed immutable update only has to terminate the new group. A failed rolling update has to run **another rolling update** to go back, and if that fails too (for instance at an instance quota), the environment is left unhealthy with a mix of configurations.

An immutable update cannot be combined with resource configuration changes. Make them as two updates, or, if one depends on the other, use blue/green.

### When a deployment brings a configuration change

The two kinds of change can meet. Suppose the source bundle of a new version changes a setting that needs new instances, such as the key name. A rolling deployment then turns into a rolling update: instances are replaced, the new ones come up with the new version, and no separate deployment runs.

With immutable **deployments** but not immutable configuration updates, such a version can instead cause an error. Make the configuration change as a separate update, or set both to immutable.

## Blue/green with a URL swap

A deployment policy updates one environment. **Blue/green** uses two: clone the current environment or launch a new one, deploy the new version there, test it, then choose **Swap environment URLs**. Beanstalk swaps the CNAME records and traffic moves to the new environment.

Use it when you want to test the full new environment before any user reaches it, or when you must move to an **incompatible platform version**, which cannot be done in place.

Two cautions. A database that Beanstalk created inside the environment does not carry over, so decouple it first so that it lives on its own. And because the switch is DNS, keep the old environment until the change has propagated and old records have expired; resolvers do not always respect the TTL.

## How the exam asks

- *A short outage is acceptable and no extra instances are wanted.* All at once.
- *No extra cost, some lost capacity acceptable.* Rolling.
- *Keep full capacity with few extra instances.* Rolling with additional batch.
- *A failure must not leave a partly updated fleet.* Immutable, or traffic splitting if a traffic percentage is also wanted.
- *Try the new version on a percentage of real users.* Traffic splitting.
- *Test a separate copy first, or change to an incompatible platform.* Blue/green.
- **Trap:** choosing rolling when capacity must not drop.
- **Trap:** expecting a failed rolling deployment to revert itself.
- **Trap:** swapping URLs while the database still belongs to the old environment.
- **Trap:** mixing up the deployment policy with the rolling update type. Changing the instance type follows the second.
- **Trap:** expecting the deployment policy to apply when the new version also changes a setting that needs new instances.

## Recap

- All at once: downtime. Rolling: less capacity. Additional batch: full capacity, mixed versions.
- Immutable and traffic splitting: new instances, clean rollback, double instances for a while.
- Traffic splitting needs an Application Load Balancer.
- Blue/green: second environment and a CNAME swap, database kept outside.

## Sources

- [Deployment policies and settings](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rolling-version-deploy.html)
- [Immutable environment updates](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environmentmgmt-updates-immutable.html)
- [Rolling environment configuration updates](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rollingupdates.html)
- [Blue/Green deployments with Elastic Beanstalk](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.CNAMESwap.html)
- [Configuration options](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/command-options.html)
