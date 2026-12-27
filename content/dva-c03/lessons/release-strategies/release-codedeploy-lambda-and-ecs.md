## A different kind of deployment

On Lambda and ECS there are no servers to install onto. You publish the Lambda version or register the ECS task definition first. A CodeDeploy deployment then **moves traffic** to the new code, on ECS after starting its tasks. Every such deployment is blue/green, there is no agent, and the revision is just an AppSpec file in YAML or JSON, stored in S3 or entered directly. The deployment group still holds the alarms and rollback settings.

## Predefined traffic shifts

The deployment configuration sets the pace. These are the predefined names, after the `CodeDeployDefault.` prefix.

| Platform | Canary | Linear and all at once |
| --- | --- | --- |
| Lambda | `LambdaCanary10Percent5Minutes`, also 10, 15, 30 | `LambdaLinear10PercentEvery1Minute`, also 2, 3, 10; `LambdaAllAtOnce` |
| ECS | `ECSCanary10Percent5Minutes`, also 15 | `ECSLinear10PercentEvery1Minutes`, also 3; `ECSAllAtOnce` |

Read a name as: pattern, share per step, wait. `Canary10Percent15Minutes` moves 10 percent, waits 15 minutes, then moves the remaining 90. `Linear10PercentEvery3Minutes` moves another 10 percent every three minutes until done. You can create custom canary and linear configurations when none fits. With a Network Load Balancer, the only predefined ECS choice is `ECSAllAtOnce`.

## Lambda deployments

A Lambda deployment shifts an **alias** from one published version to another, using the weighted routing you met in "Versions, aliases and weighted routing". The AppSpec file names all four values:

```yaml
version: 0.0
Resources:
  - checkout:
      Type: AWS::Lambda::Function
      Properties:
        Name: "checkout"
        Alias: "live"
        CurrentVersion: "7"
        TargetVersion: "8"
Hooks:
  - BeforeAllowTraffic: "CodeDeployHook_checkoutPreTraffic"
  - AfterAllowTraffic: "CodeDeployHook_checkoutPostTraffic"
```

`CurrentVersion` is where the traffic points now and `TargetVersion` is where it should go. Callers must invoke the alias, or the shift changes nothing for them.

A Lambda deployment has two hooks, each a Lambda function:

- **`BeforeAllowTraffic`** runs before any traffic moves.
- **`AfterAllowTraffic`** runs after all traffic has moved.

Neither runs between canary or linear steps. Watching the period in between is the job of CloudWatch alarms.

## The hook contract

A hook function is not judged by what it returns. CodeDeploy passes it two values, and the function must **call back** with the result by calling `PutLifecycleEventHookExecutionStatus`. If CodeDeploy hears nothing within **one hour**, the deployment is considered failed.

```python
import boto3

codedeploy = boto3.client("codedeploy")

def handler(event, context):
    status = "Failed"
    try:
        run_checks()  # sketch: raises when the new version misbehaves
        status = "Succeeded"
    except Exception as error:
        print(f"validation failed: {error}")
    codedeploy.put_lifecycle_event_hook_execution_status(
        deploymentId=event["DeploymentId"],
        lifecycleEventHookExecutionId=event["LifecycleEventHookExecutionId"],
        status=status,
    )
```

The status starts as `Failed`, so only checks that complete can pass the release. If the callback itself raises, let it: the invocation then shows an error. What the code cannot report is being cut off, for instance by the function's own timeout. CodeDeploy then waits out the hour, so give the checks their own shorter limit. The function's execution role must allow the callback.

In `BeforeAllowTraffic` the alias still points to the old version, so the checks must call the **new version** by its number. A test that calls the alias tests the old code and passes.

### One deployment, start to finish

With the file above and a 10 percent canary over five minutes:

1. `CodeDeployHook_checkoutPreTraffic` runs while all requests still go to version 7. It tests version 8 directly and reports.
2. On success, the alias sends 10 percent of requests to version 8.
3. Five minutes pass. An alarm attached to the deployment group can stop the release here.
4. The remaining 90 percent moves to version 8.
5. `CodeDeployHook_checkoutPostTraffic` runs against the fully shifted release and reports.

A failure at step 1 costs users nothing. A failure found at step 5 has already reached everyone, so it relies on rollback to move traffic back. Put the checks that can run without real traffic in the first hook, and keep the second for what only shows once the version is live.

## The same thing in AWS SAM

AWS SAM sets up CodeDeploy for you from the template; "Versions, aliases and weighted routing" shows `AutoPublishAlias` with `DeploymentPreference` and `Alarms`. The preference also takes the two hooks, under different names:

```yaml
DeploymentPreference:
  Type: Canary10Percent10Minutes
  Alarms:
    - !Ref CheckoutErrorsAlarm
  Hooks:
    PreTraffic: !Ref PreTrafficFunction
    PostTraffic: !Ref PostTrafficFunction
```

This is a fragment: the alarm and the two functions are defined elsewhere in the template. `PreTraffic` is the before hook and `PostTraffic` the after hook. A failed hook or a triggered alarm rolls the release back. SAM `Type` values drop the `CodeDeployDefault.Lambda` prefix.

SAM creates the CodeDeploy resources for you, and you can see them in the CodeDeploy console. `AutoPublishAlias` detects new code from a change to the location of the function's code in S3, publishes a version and manages the alias.

One catch: a gradual shift needs a **previous version** to shift from. For a brand new function, deploy once with `AutoPublishAlias` only, then add `DeploymentPreference`.

## ECS deployments with CodeDeploy

CodeDeploy starts a **replacement task set** next to the original one and moves the load balancer between them. It needs:

- an ECS service whose **deployment controller is CodeDeploy**;
- an Application or Network Load Balancer with a **production listener**;
- **two target groups**, one for each task set;
- optionally a **test listener**, which reaches the replacement while users still reach the original.

The two target groups take turns. CodeDeploy treats the one serving the current primary task set as the original and gives the other to the replacement, so the next release uses them the other way round. Do not build tooling that assumes one of them is always production.

The AppSpec file names the task definition and where traffic goes:

```yaml
version: 0.0
Resources:
  - TargetService:
      Type: AWS::ECS::Service
      Properties:
        TaskDefinition: "arn:aws:ecs:us-east-1:111122223333:task-definition/web:12"
        LoadBalancerInfo:
          ContainerName: "web"
          ContainerPort: 8080
Hooks:
  - AfterAllowTestTraffic: "CodeDeployHook_webSmokeTests"
```

The container name must exist in that task definition. Include the revision number: without it, ECS uses the latest active revision, which may not be the one you tested.

### ECS hooks, in order

| Hook | Runs |
| --- | --- |
| `BeforeInstall` | before the replacement task set exists |
| `AfterInstall` | once it exists, before any traffic |
| `AfterAllowTestTraffic` | while the test listener serves it |
| `BeforeAllowTraffic` | before production traffic shifts |
| `AfterAllowTraffic` | after production traffic has shifted |

Automated tests of the new version before users see it belong in `AfterAllowTestTraffic`. Without a test listener that hook is ignored. A rollback is not possible at `BeforeInstall`; the later hooks can trigger one.

After a successful deployment the original task set is terminated. The deployment group sets **when** production traffic is rerouted and **when** the original task set is terminated. While the old tasks still run, returning to them is only a matter of rerouting traffic. CloudFormation can also run ECS blue/green releases through stack updates, without a CodeDeploy application or group of your own. ECS also has built-in strategies, covered in "Deploying ECS services". Choose by the deployment controller the service uses.

## How the exam asks

- *"Validate a new Lambda version before it receives traffic."* A `BeforeAllowTraffic` (SAM: `PreTraffic`) function that reports its status.
- *"Run integration tests after the shift."* `AfterAllowTraffic` (`PostTraffic`).
- *"Test the new ECS tasks while users still use the old ones."* Test listener plus `AfterAllowTestTraffic`.
- *"10 percent first, the rest later"* against *"10 percent every few minutes"*: canary against linear.
- *"The deployment waits and then fails, although the hook function finished."* It never called back.
- **Trap:** returning a success value from the hook and expecting CodeDeploy to read it.
- **Trap:** looking for `ApplicationStop` or `ValidateService` in a Lambda or ECS AppSpec file. Those are server events.
- **Trap:** expecting a hook at each traffic step of a CodeDeploy canary.
- **Trap:** adding gradual deployment to the very first release of a function.

## Recap

- Lambda and ECS releases shift traffic; the revision is only an AppSpec file.
- Lambda hooks: `BeforeAllowTraffic`, `AfterAllowTraffic`.
- ECS hooks add install and test-traffic stages; test traffic needs a test listener.
- A hook calls back `Succeeded` or `Failed` within an hour.
- SAM calls the hooks `PreTraffic` and `PostTraffic` and needs a previous version.

## Sources

- [Deployments on an AWS Lambda compute platform](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-lambda.html)
- [Deployments on an Amazon ECS compute platform](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-ecs.html)
- [Working with deployment configurations in CodeDeploy](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-configurations.html)
- [AppSpec 'resources' section](https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-resources.html)
- [AppSpec 'hooks' section](https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html)
- [AppSpec file example](https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-example.html)
- [Deploying serverless applications gradually with AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/automating-updates-to-serverless-apps.html)
- [Lambda execution role](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html)
