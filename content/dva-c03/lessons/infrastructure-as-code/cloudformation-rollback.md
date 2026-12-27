## What happens by default

A half-built environment is hard to reason about, so CloudFormation aims for all or nothing.

- If **creating** a stack fails, it rolls back by deleting the resources it had created.
- If **updating** a stack fails, it rolls the changes back to the last known working state. The stack ends in `UPDATE_ROLLBACK_COMPLETE`.

So after a failed update you are running the previous configuration, and the stack events tell you which resource failed and why. Fix the cause and deploy again.

Rollback restores what CloudFormation manages from its record of the stack. It cannot know about changes made outside it, which is where rollback can itself fail.

## Keeping what succeeded

While you are still developing a template, rolling back wastes time: a slow database is created, one small resource fails, and everything is torn down. The option **preserve successfully provisioned resources** changes that. In the CLI it is `--disable-rollback` (on `create-stack`, `--on-failure DO_NOTHING` does the same).

```bash
aws cloudformation create-stack --stack-name orders-dev \
  --template-body file://template.yaml --disable-rollback
```

On a failure, CloudFormation stops at the first error in each independent chain of dependencies; unrelated chains carry on. The stack stays in `CREATE_FAILED` or `UPDATE_FAILED`, and you choose:

- **Retry**: the cause was outside the template, such as a missing IAM permission.
- **Update**: the template was wrong; submit a corrected one. Keep the preserve option on to update a failed stack.
- **Roll back**: give up and return to the last stable state (`rollback-stack`). A stack that never had a stable state is deleted.

During an update, preserving keeps the resources that succeeded while the failed ones go back to their last stable state. A resource with no stable state to return to, such as a new one that failed, is deleted at the next stack operation. One limit: rollback cannot be disabled for updates that replace a resource.

**Express mode**, an option that reports success as soon as configuration is applied, without waiting for resources to stabilize, turns automatic rollback **off** by default. It is meant for development.

## Rolling back on alarms

CloudFormation knows whether resources were created, not whether your application works. A function can deploy perfectly and then fail every request. **Rollback triggers** close that gap: you give CloudFormation the ARNs of CloudWatch alarms (metric or composite, at most five), and if any goes to `ALARM` during the create or update, the whole operation is rolled back.

A **monitoring time** of 0 to 180 minutes extends the watch after all resources are deployed. It exists because errors often show up only once traffic reaches the new version. For updates, CloudFormation also waits for this period before deleting the old resources, so there is something to return to.

```bash
aws cloudformation update-stack --stack-name orders \
  --template-body file://template.yaml \
  --rollback-configuration \
  "RollbackTriggers=[{Arn=arn:aws:cloudwatch:us-east-1:111122223333:alarm:OrdersErrors,Type=AWS::CloudWatch::Alarm}],MonitoringTimeInMinutes=15"
```

Details that change behavior:

- `INSUFFICIENT_DATA` does not trigger a rollback. To have silence count as failure, configure the alarm to treat missing data as breaching.
- If a listed alarm does not exist, the stack operation fails and rolls back.
- Triggers are not monitored while an update is being rolled back.
- With a monitoring time of 0, alarms are still watched while the operation is running.

Shifting a small share of traffic to a new Lambda version and rolling that back is a different mechanism, run by CodeDeploy, and belongs to "Release strategies and rollback".

### A worked deployment

A team updates an `orders` stack to change a function's code, with an error alarm as a rollback trigger and a monitoring time of 15 minutes.

1. CloudFormation applies the changes to the resources. The alarm is watched all the while.
2. All resources finish and the 15 minutes of monitoring begin. If the update replaced any resources, the old ones have not been deleted yet.
3. After 4 minutes, real traffic pushes the error rate over the threshold and the alarm goes to `ALARM`.
4. CloudFormation rolls back the whole update, including the changes that had succeeded.

Had the alarm stayed quiet, CloudFormation would have finished at the end of the window, cleaning up any replaced resources. The window is a trade: a longer one catches slower problems but keeps the deployment open longer. You can also set a monitoring time with no alarms at all, check the application by hand and cancel the update if something looks wrong.

A trigger is only as good as its alarm. An alarm that receives no data during the window may never reach `ALARM`, and then a broken release gets through. To make silence count as failure, set the alarm to treat missing data as breaching.

## When the rollback fails

Sometimes CloudFormation cannot get back. A typical case: someone deleted a database outside CloudFormation, the update fails, and the rollback tries to return to a database that no longer exists. The stack is now in **`UPDATE_ROLLBACK_FAILED`**.

In this state the stack **cannot be updated**, and a change set cannot be executed on it. The way forward is to finish the rollback:

1. Fix the cause, for example restore what is missing or correct the permission. Some failures, such as a timeout, need no change.
2. Run **continue update rollback**. The stack reaches `UPDATE_ROLLBACK_COMPLETE` and can be updated again.

```bash
aws cloudformation continue-update-rollback --stack-name orders
```

If the cause cannot be fixed, you can force it. `--resources-to-skip` names the logical IDs that could not roll back (inside nested stacks, `NestedStackName.LogicalId`, where the first part is the child stack's actual name, visible in its ARN), and `--force-rollback` skips every resource whose rollback failed. The two cannot be combined. Skipping is a last resort: CloudFormation marks those resources as updated although they do not match the template. You must make the resource and template agree before the next update, or later updates may fail and leave the stack unrecoverable. Stack drift detection will not reveal the mismatch, because it reports skipped resources as `NOT_CHECKED`; run `DetectStackResourceDrift` on each skipped resource.

## Choosing the right tool

| Need | Use |
|---|---|
| Undo a failed deployment | Default automatic rollback |
| Debug without rebuilding everything | Preserve successfully provisioned resources |
| Undo a deployment that harms the application | Rollback triggers |
| Recover a stuck rollback | Continue update rollback |

## How the exam asks

- *"Roll back the stack automatically if the error rate rises just after deployment."* Rollback triggers with a monitoring time.
- *"Troubleshoot the failed resource without losing the ones already created."* Preserve successfully provisioned resources.
- *"The stack is in `UPDATE_ROLLBACK_FAILED`."* Fix the cause, then continue the update rollback.
- *"Stack creation failed and the resources it had created are gone."* That is the default rollback working; read the stack events for the first failure.

The traps:

- Trying to update a stack in `UPDATE_ROLLBACK_FAILED`.
- Skipping resources as the first move, leaving template and reality apart.
- Expecting an alarm to affect CloudFormation without being configured as a rollback trigger.
- Expecting `INSUFFICIENT_DATA` to trigger a rollback.
- Disabling rollback in production to "save time", which leaves a partly applied change running.

## Recap

- Failed creations are cleaned up; failed updates return to the last working state.
- Disabling rollback keeps successful resources so that you can retry, update or roll back.
- Rollback triggers tie the deployment to CloudWatch alarms, with up to 180 minutes of monitoring.
- `UPDATE_ROLLBACK_FAILED` needs continue update rollback; skipping resources leaves work to reconcile.

## Sources

- [How CloudFormation works](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-overview.html)
- [Choose how to handle failures when provisioning resources](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stack-failure-options.html)
- [Roll back your stack on alarm breach](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-rollback-triggers.html)
- [Continue rolling back an update](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-continueupdaterollback.html)
- [Prevent updates to stack resources](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html)
