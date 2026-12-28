## Find the log that has the reason

A failed deployment usually reports a short summary at the top and the real reason further down. When you call Lambda directly, the error is in the command's output. When another tool deploys for you, such as CloudFormation, CodeDeploy or CodePipeline, the response from the service is in **that tool's** logs or event stream.

Also separate two outcomes. A deployment can fail to **go through**, leaving the old code running, or go through and break at **runtime**. The first is a deployment error. The second is diagnosed like any other failing request.

## Lambda: the upload is refused

**Too large.** A .zip uploaded directly is limited to **50 MB** zipped, and exceeding that gives `RequestEntityTooLargeException`. Upload the archive to S3 and point the function at it with `S3Bucket` and `S3Key`. S3 lifts only that limit: the unzipped contents, layers included, must still fit in **250 MB**. Beyond it, use a container image.

**Wrong Region.** The bucket must be in the same Region as the function, otherwise S3 answers `PermanentRedirect`. Keep one artifact bucket per Region.

**Code storage full.** `CodeStorageExceededException` means the account's storage for functions and layers in the Region is used up. Old versions count, so delete unused versions and functions, move shared code into layers, or use self-managed S3 code storage.

**Environment variables.** They are refused if together they exceed **4 KB**, or if you try to set a key that Lambda reserves, such as `AWS_REGION`. The 4 KB covers key names and punctuation as well as values.

**Quotas.** A request for more reserved or provisioned concurrency than the account can give, or more memory than its quota, is rejected. New accounts have reduced quotas. You can request more concurrency, but not a higher memory quota.

**Layer conversion failed.** Lambda could not merge a layer with the function. Remove unused files and symbolic links from the layer, and rename files that clash with directory names in another layer.

### The function is busy

A `ResourceConflictException` saying the function is `Pending` means an earlier operation has not finished. Creating a function attached to a VPC leaves it `Pending` while network interfaces are created, and it cannot be invoked or changed meanwhile. A script that updates the function immediately after creating it should wait for the state to change. If a function stays `Pending` for more than six minutes, calling `UpdateFunctionCode`, `UpdateFunctionConfiguration` or `PublishVersion` cancels the stuck operation and marks it `Failed`, after which you can try again.

## Lambda: the upload works, the start fails

Lambda accepts the package, and the function then fails to load or run.

| Error | Cause |
| --- | --- |
| Cannot find module, unable to import | Handler setting names the wrong file or class, or a dependency was not packaged |
| Handler is undefined or not exported | Method name in the handler setting does not match |
| Permission denied on a file in `/var/task` | File permissions inside the archive |
| `Runtime.InvalidEntrypoint` (custom runtime) | No executable `bootstrap` at the root |

Dependencies must be in the .zip, installed where the runtime looks for them, or in a layer. For permissions, the package needs `644` on ordinary files and `755` on directories and executables. A library with C or C++ extensions that fails to load was probably built for a different platform, which the Lambda packaging topic covers. For a container image, the `ENTRYPOINT` must be an absolute path and not a symlink.

### Provisioned concurrency blocks an update

"Invalid alias configuration for provisioned concurrency" appears when Lambda cannot initialize environments for an alias with provisioned concurrency, for example because initialization code throws. Lambda initializes these ahead of traffic, so the fault stops the deployment. Point the alias back to a working version, fix the initialization code, publish a new version and move the alias.

## CodeDeploy: where to look

For **EC2 and on-premises** deployments there are logs on each instance, and the CloudWatch agent can collect them centrally. On Linux:

```bash
# the agent itself
less /var/log/aws/codedeploy-agent/codedeploy-agent.log

# output of your lifecycle scripts, for one deployment
less /opt/codedeploy-agent/deployment-root/<deployment-group-id>/<deployment-id>/logs/scripts.log
```

The console's **View events** and **View logs** links show which lifecycle event failed, as does `aws deploy get-deployment-instance`.

Deployments to **Lambda and ECS have no such log files**: there is no agent. Read the deployment's events, the hook function's own logs, and for ECS the service events.

The deployment's error code narrows the search: `AGENT_ISSUE` (agent not installed or running), `IAM_ROLE_MISSING` or `IAM_ROLE_PERMISSIONS` (service role), `NO_INSTANCES` (wrong tags or an empty Auto Scaling group; freshly applied tags also take a few minutes to be read, so a newly tagged instance can be left out), `HEALTH_CONSTRAINTS` (too many instances failed or too few were healthy) and `HEALTH_CONSTRAINTS_INVALID` (the deployment could not start with so few instances).

### All lifecycle events skipped

Your scripts never ran, so look at what lets the deployment reach the instance. Check that:

- the agent is installed and running;
- the instance can reach CodeDeploy and S3 over HTTPS (a NAT gateway for a private subnet);
- an HTTP proxy, if used, is set in the agent's `:proxy_uri:` setting;
- the instance profile exists and allows the calls;
- the **CodeDeploy service role** has the permissions it needs;
- the clock is right, and disk and memory are not exhausted.

### A specific lifecycle event fails

| Event | Usual cause |
| --- | --- |
| `ApplicationStop` | A script from the **previous** successful revision |
| `DownloadBundle` | Instance profile cannot read the revision, or other Region |
| `AllowTraffic` | Load balancer health checks misconfigured |
| A script times out | A process that never returns |

A broken `ApplicationStop` script cannot be repaired by the new revision. `BeforeBlockTraffic` and `AfterBlockTraffic` also run from the previous successful revision. For any of the three, create a deployment that ignores these failures (`--ignore-application-stop-failures`), so that the new scripts are installed.

A script that starts a server must detach it completely, or CodeDeploy keeps waiting:

```bash
#!/bin/bash
/opt/app/server.sh > /dev/null 2> /dev/null < /dev/null &
```

A trailing `&` alone is not enough, because the process still holds the output streams.

"A specified file already exists at this location" means the target folder has a file that the previous deployment did not install, often after deleting and recreating a deployment group. Choose to overwrite or retain existing content, or remove the file.

## CodeDeploy for Lambda and ECS

| Message or symptom | Cause |
| --- | --- |
| Timed out waiting for the replacement task set | Tasks never healthy, such as a wrong image name |
| Timed out waiting for a status callback | The hook function never reported a result |
| Lifecycle event validation functions failed | A hook reported `Failed`; read its logs |
| Timed out waiting for a notification to continue | The manual reroute wait expired |

An ECS all-at-once deployment can report **success** while the new tasks fail health checks, because the load balancer checks them only after traffic has moved. Canary or linear shifting (which on ECS needs an Application Load Balancer), or a test listener with a `BeforeAllowTraffic` hook, finds the problem before users do.

For Lambda, a deployment stopped by hand with no rollback configured can leave the alias split between two versions, and later deployments fail. Set the alias's weighted routing to none, then deploy again.

CloudFormation failures, rollback states and how to recover are taught in "Failures and rollback", in the infrastructure as code topic. Release strategies and rollback settings are in their own topic.

## How the exam asks

The stem gives a symptom in a pipeline or a deployment and asks where to look or what to fix.

- *"An EC2 deployment fails in a script; find the output."* The scripts log on the instance, or in CloudWatch.
- *"The fixed `ApplicationStop` script still fails."* It comes from the last successful revision.
- *"Every event is skipped on new instances."* Agent, network, instance profile or service role.
- *"Update fails on an alias with provisioned concurrency."* Initialization code; roll the alias back.
- *"Archive too large to upload."* Deploy through S3 in the same Region.

The traps:

- Looking for CodeDeploy agent logs for a Lambda deployment.
- Fixing `ApplicationStop` by shipping a new script alone.
- Adding instances or permissions for a script that never returns.
- Trusting a successful all-at-once deployment as proof of health.

## Recap

- Read the logs of the tool that deployed.
- Lambda refusals: size, Region, storage, environment variables, quotas, state.
- Lambda start failures: handler name, file permissions, bootstrap, build platform.
- CodeDeploy agent and script logs exist only for EC2 and on-premises.
- `ApplicationStop` runs the old script.
- Skipped events: check the instance, its network and the roles, not the scripts.

## Sources

- [Troubleshoot deployment issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-deployment.html)
- [Troubleshoot invocation issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-invocation.html)
- [Troubleshoot execution issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-execution.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Working with .zip file archives for Python](https://docs.aws.amazon.com/lambda/latest/dg/python-package.html)
- [View log data for CodeDeploy EC2/On-Premises deployments](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployments-view-logs.html)
- [Error codes for AWS CodeDeploy](https://docs.aws.amazon.com/codedeploy/latest/userguide/error-codes.html)
- [Troubleshoot EC2/On-Premises deployment issues](https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html)
- [Troubleshoot instance issues](https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-ec2-instances.html)
- [Troubleshoot Amazon ECS deployment issues](https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-ecs.html)
- [Troubleshoot AWS Lambda deployment issues](https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments-lambda.html)
