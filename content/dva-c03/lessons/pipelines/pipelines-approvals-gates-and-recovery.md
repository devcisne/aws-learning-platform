## Manual approval actions

Some releases need a person to look first: a change review, manual testing, or a sign-off on text before it is published. An **approval action** stops the execution at that point until someone with permission approves or rejects it.

- **Approved**: the execution continues.
- **Rejected**, or no answer within **seven days**: the action fails, so the execution goes no further.

Approval actions cannot be placed in a source stage. A stage that holds one stays **locked** while it waits, so newer executions queue or supersede one another behind it, depending on the execution mode. In the console you add an approval by editing an existing pipeline; to include one when creating a pipeline, use the CLI.

To tell approvers, an action can carry three optional settings:

| Setting | Configuration key | What it does |
| --- | --- | --- |
| SNS topic ARN | `NotificationArn` | Publishes a message when the pipeline stops |
| URL for review | `ExternalEntityLink` | Page or application to inspect |
| Comments | `CustomData` | Text for the reviewer |

The topic must be in the **same Region** as the pipeline, and the **pipeline service role** needs permission to use Amazon SNS. SNS delivers to all subscribers, such as email addresses, queues, HTTPS endpoints or Lambda functions. Variables work here too, so a comment can include `#{SourceVariables.CommitMessage}`.

```json
{
  "name": "ApproveRelease",
  "actionTypeId": {
    "category": "Approval",
    "owner": "AWS",
    "provider": "Manual",
    "version": "1"
  },
  "configuration": {
    "NotificationArn": "arn:aws:sns:us-east-2:111122223333:release-approvals",
    "ExternalEntityLink": "https://staging.example.com",
    "CustomData": "Check the checkout page before approving."
  },
  "runOrder": 1
}
```

A common layout puts the approval in the production stage with a lower `runOrder` than the deployment, so nothing deploys until it passes.

## Who may approve

Approving is a separate permission from editing pipelines. The managed policy `AWSCodePipelineApproverAccess` covers approvals in the whole account. To narrow it, allow `codepipeline:PutApprovalResult` on one action, whose ARN names the pipeline, stage and action:

```json
{
  "Effect": "Allow",
  "Action": "codepipeline:PutApprovalResult",
  "Resource": "arn:aws:codepipeline:us-east-2:111122223333:MyPipeline/Production/ApproveRelease"
}
```

The approver also needs permission to read the pipeline (`GetPipeline`, `GetPipelineState`, `GetPipelineExecution`).

To respond from a script, first read the pipeline state and take the `token` of the pending approval. Then send the result with that token:

```bash
aws codepipeline get-pipeline-state --name MyPipeline
# Copy the approval action's token from latestExecution into approval.json
aws codepipeline put-approval-result --cli-input-json file://approval.json
```

The JSON file names the pipeline, stage, action and token, and a `result` with a `status` of `Approved` or `Rejected` and a summary.

## Automated gates: stage conditions

A person is not always needed. A **stage condition** runs one or more **rules** at a defined moment and applies a result when they are not met. All rules in a condition must succeed.

| Condition | Checked | Possible results |
| --- | --- | --- |
| Entry (`beforeEntry`) | Before the stage runs | Fail, Skip |
| On success (`onSuccess`) | After the stage succeeds | Fail, Rollback |
| On failure (`onFailure`) | After the stage fails | Rollback, Retry |

Retry here is the automatic stage retry described below. It is set as the on-failure result, so it is an alternative to rolling back, not an addition to it.

The available rules include:

- `CloudWatchAlarm`: check the state of an alarm when the rule is evaluated, for example to block a change while production is unhealthy. If the alarm is `OK` at the first check, the rule succeeds at once, so do not count on it to keep watching for errors that show up later. If the alarm is in `ALARM`, an optional wait time gives it a chance to clear.
- `DeploymentWindow`: allow releases only at times given by a cron expression.
- `LambdaInvoke`: run your own check in a function.
- `VariableCheck`: compare a pipeline variable with a value.

A **Skip** result works only with `LambdaInvoke` and `VariableCheck`, and cannot be overridden. Other conditions **can** be overridden, either while the rule runs or when the execution is started, which is worth remembering when a gate has to be strict.

An entry condition is evaluated after the execution enters the stage, so the stage is already locked while the rules run.

## Where to place checks

A stage processes one execution at a time, and that decides where a check belongs. If you deploy to a test environment and run integration tests **in the same stage**, the tests are guaranteed to run against the change that was just deployed, because no other execution can enter until the stage is done. Put the tests in a later stage and a newer change may have replaced the one in the test environment before they start.

The same reasoning applies to approvals. Grouping the deployment to a test environment, its tests and the sign-off in one stage means the reviewer is looking at exactly the change that will move on. The cost is that the stage stays locked while the reviewer decides, which can be days, and nothing else can be deployed to that environment meanwhile. So group what must refer to the same change, and no more: a stage with too many actions takes long to release anything, while too many small stages let many changes be in flight at once.

## Retrying a failed stage

When a stage fails, you do not have to run the whole pipeline again. You can retry:

- **failed actions** only, leaving successful ones alone and running actions continuing; or
- **the whole stage** from its first action.

```bash
aws codepipeline retry-stage-execution --pipeline-name MyPipeline \
  --stage-name Deploy --pipeline-execution-id b59babff-5f34-EXAMPLE \
  --retry-mode FAILED_ACTIONS
```

The other value is `ALL_ACTIONS`. Be aware that a retry can overwrite output artifacts that successful actions produced earlier in the same execution. You cannot retry an execution that a newer one has superseded, or after the pipeline's structure has changed.

A stage can also be set to retry **automatically**, once, in either mode. This suits a flaky external step. AWS documents that automatic retry cannot be combined with on-failure conditions.

## Rolling back

A retry runs the same change again. A **rollback** returns a stage to an execution that **succeeded in that stage** before. It creates a new execution, marked as a rollback, that reuses the source revisions, variables and artifacts of the target. Nothing is rebuilt from the newest source.

You can roll back manually, or configure a stage to do it automatically when it fails or when a condition such as an alarm is not met. The limits are:

- A source stage cannot be rolled back.
- The target must come from the current version of the pipeline structure.
- The target cannot itself be a rollback execution.
- `PARALLEL` mode does not support stage rollback, nor failure conditions that roll back.

This is rollback at the level of the pipeline. How a deployment service shifts traffic and reverts a release is covered later, in the release strategies topic.

## How the exam asks about this

- *A manager must approve before production, and be notified by email.* A manual approval action with an SNS topic that has an email subscription. A disabled transition also stops changes, but notifies nobody and asks nobody to approve.
- *Approve only one pipeline's production action.* `PutApprovalResult` scoped to that action's ARN, not the account-wide managed policy.
- *Releases only during business hours, with no person involved.* A deployment window rule.
- *Do not deploy while an alarm is firing.* An entry condition with a CloudWatch alarm rule.
- *A stage's actions pass, but an error alarm is already firing when they finish; revert automatically.* An on-success condition with an alarm rule and a Rollback result.
- *One of several parallel tests failed for a temporary reason.* Retry failed actions.
- *Traps.* An unanswered approval does not wait forever. A rollback does not rebuild the latest commit, and it cannot target a source stage.

## Recap

- Approval actions pause for up to seven days; silence counts as failure.
- Notify through SNS; grant `PutApprovalResult` narrowly.
- Entry, success and failure conditions run alarm, window, function or variable rules.
- Retry repeats the same execution; rollback returns a stage to an earlier successful one.

## Sources

- [Add a manual approval action to a stage](https://docs.aws.amazon.com/codepipeline/latest/userguide/approvals.html)
- [Add a manual approval action](https://docs.aws.amazon.com/codepipeline/latest/userguide/approvals-action-add.html)
- [Approve or reject an approval action](https://docs.aws.amazon.com/codepipeline/latest/userguide/approvals-approve-or-reject.html)
- [Grant approval permissions](https://docs.aws.amazon.com/codepipeline/latest/userguide/approvals-iam-permissions.html)
- [Configure conditions for a stage](https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-conditions.html)
- [Configuring stage retry](https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-retry.html)
- [Configuring stage rollback](https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-rollback.html)
- [Concepts](https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts.html)
- [How pipeline executions work](https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html)
