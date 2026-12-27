## Three separate questions

Undoing a release involves three things that are easy to blur: **noticing** that it is bad, **stopping** it from going further, and **returning** to the good version. CodeDeploy has a setting for each. Turning on one does not turn on the others.

## Noticing: what counts as bad

A deployment can **fail** by itself: a hook script exits non-zero or times out, a validation function reports `Failed` or never reports, or too few instances stay healthy. That only covers what the deployment checks.

An application can install cleanly, pass its checks and then return errors to users. For this you attach **CloudWatch alarms** to the deployment group, up to ten of them. An alarm watches one metric against a threshold, for example the errors of a Lambda function.

Three requirements are easy to miss:

- the alarm must **already exist** in CloudWatch, and you enter its name exactly;
- the CodeDeploy **service role** needs permission to read CloudWatch;
- the metric has to move when the release is bad, so an alarm on CPU says little about wrong responses.

If CodeDeploy cannot retrieve an alarm's status, an option lets the deployment continue anyway. Leave it off when a missed alarm costs more than a stalled release. Another option ignores the alarms entirely, meant for switching monitoring off temporarily.

## Stopping is not rolling back

When an attached alarm activates, the deployment **stops** and its status becomes **Stopped**. That prevents further instances or traffic from moving. It does not by itself restore anything.

Rollback is configured separately, on the deployment group, with either or both triggers:

| Setting | Redeploys the last good revision when |
| --- | --- |
| Roll back when a deployment fails | the deployment fails |
| Roll back when alarm thresholds are met | a listed alarm activates |

A single deployment can override the group's settings, and you can disable rollbacks temporarily without deleting the configuration. An SNS trigger on the group can tell you when a rollback happens. A notification informs; it does not act.

Picture a release that moves 10 percent of traffic and waits, with one alarm on errors. With the alarm attached and no rollback setting, a spike stops the deployment and leaves you to decide what happens next. With rollback on alarm thresholds as well, the same spike also starts a new deployment of the last good revision, and nobody has to be awake.

## What a rollback actually is

CodeDeploy rolls back by making a **new deployment**, with its own ID, of the **last known good revision**. It does not rewind the failed one. What that means differs by platform.

| Platform | Return path |
| --- | --- |
| Lambda | traffic goes back to the previous version |
| ECS | traffic is rerouted to the original task set |
| EC2 in place | the old revision is installed again |
| EC2 blue/green | traffic returns to original instances, if kept |

Shifting traffic back to something still running is fast. Reinstalling takes another deployment, with its own batches and its own chance to fail. That is the practical argument for blue/green when the way back matters.

For an ECS validation hook there is a related detail. If validation fails and rollbacks are configured, the components return to their state from the start of the deployment. Without rollbacks, the deployment is marked `Failed` and things stay as they are.

## What an instance rollback does not undo

On servers, before installing the old revision CodeDeploy removes the files that the last successful deployment installed, using a cleanup file it keeps on each instance. Two things survive:

- **files that scripts created** are not on that list;
- **anything a script did** is not reverted, whether it changed a configuration file, started a job or altered a database.

So write hooks that can be run again safely, and that clear out what an earlier run produced. Keep changes to shared data compatible with the previous version.

Files you placed by hand in a target folder are handled by a choice made per deployment: **fail** the deployment, **overwrite** them, or **retain** them. A rollback uses the choice of the last successful deployment. A failed deployment that overwrote may already have removed files you expected to keep, and the rollback cannot bring them back.

## Manual rollback and stopping by hand

Without automatic rollback, you go back by **deploying an earlier revision** yourself. This is also how you recover an application left in an unknown state.

You can stop a running deployment with the console or `stop-deployment`. The console offers **Stop deployment**, or **Stop and roll back deployment**. A stop may succeed at once, stay pending while events finish, or fail, and past a certain point a deployment cannot be stopped. Stopping a server deployment can leave instances in an indeterminate state, with scripts run on some and not others.

## Rollback outside CodeDeploy

Each release tool has its own way back, covered in its own lesson:

- **Lambda alias by hand:** point the alias at the old version and clear the weights.
- **API Gateway canary:** turn the canary off. Until you promote it, the production release has not changed.
- **ECS rolling update:** the circuit breaker, with its rollback option on, or deployment alarms return to an earlier revision. The circuit breaker works only for this strategy.
- **ECS blue/green, canary and linear:** while the blue revision is still running, rolling back means moving traffic to it. Canary and linear releases can do that automatically from CloudWatch alarms.
- **Elastic Beanstalk:** when an immutable deployment fails, the new instances are terminated. When traffic splitting fails or is aborted, traffic is also rerouted to the old ones. All at once, rolling and rolling with additional batch need a **manual redeploy**. A URL swap is swapped back. Once an immutable or traffic-splitting deployment has succeeded, the old instances are gone, so going back means deploying the earlier application version, which you can pick from the list of versions.

CloudFormation has its own rollback behavior, which belongs to the infrastructure as code topic.

## Choosing under a constraint

| Requirement | Choice |
| --- | --- |
| Undo automatically when error rate rises | alarm plus rollback on alarm |
| Undo automatically when a script fails | rollback on failure |
| Smallest share of users affected | canary with alarms |
| Fastest return on EC2 | blue/green, keep originals |
| Only be told, decide manually | SNS trigger |

Combine detection and exposure. A canary without alarms relies on someone watching. With an all-at-once release, an alarm acts only after everyone has the defect. The waiting time matters too: the alarm has to have enough data to change state **before** the rest of the traffic moves.

## How the exam asks

- *"Automatically revert when errors increase during a Lambda canary."* A CloudWatch alarm on the deployment group, with rollback enabled for it.
- *"The deployment stopped when the alarm fired but the new version is partly in place."* Rollback on alarm thresholds was not enabled.
- *"Return to the previous version of an application on EC2."* Redeploy the previous revision, or rely on automatic rollback.
- *"Rollback ran, yet the application still misbehaves."* A script changed something the rollback does not track.
- **Trap:** believing a rollback restores the old deployment record. It creates a new deployment.
- **Trap:** expecting an alarm to act when it is only attached in CloudWatch and not to the deployment group.
- **Trap:** choosing "roll back when a deployment fails" for a problem that only a metric reveals.
- **Trap:** expecting a traffic rollback to undo data the new version already wrote.

## Recap

- Detect, stop and return are separate settings.
- An alarm stops; rollback on alarm thresholds brings the old version back.
- A rollback is a new deployment of the last good revision.
- On servers, script side effects and script-created files remain.
- Traffic-based rollback is faster than reinstalling.

## Sources

- [Redeploy and roll back a deployment with CodeDeploy](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployments-rollback-and-redeploy.html)
- [Configure advanced options for a deployment group](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-groups-configure-advanced-options.html)
- [Monitoring deployments with CloudWatch alarms in CodeDeploy](https://docs.aws.amazon.com/codedeploy/latest/userguide/monitoring-create-alarms.html)
- [Stop a deployment with CodeDeploy](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployments-stop.html)
- [Deployments on an Amazon ECS compute platform](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-ecs.html)
- [Deployments on an AWS Lambda compute platform](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-lambda.html)
- [Deploying applications to Elastic Beanstalk environments](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.deploy-existing-version.html)
