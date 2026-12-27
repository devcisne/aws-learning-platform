## The pieces

CodeDeploy automates releases to three **compute platforms**: EC2/On-Premises, Lambda and Amazon ECS. This lesson is about the first, where your code runs on servers you can see.

- An **application** is the named container for everything else.
- A **deployment group** says which instances to update, chosen by tags, Auto Scaling group names, or both, and holds settings such as alarms and rollback.
- A **revision** is an archive of your files and scripts plus an **AppSpec file** at its root, stored in Amazon S3 or GitHub.
- A **deployment configuration** says how many instances may be taken down at once and what counts as success.
- A **deployment** applies one revision to one group.

Every instance runs the **CodeDeploy agent**, which polls CodeDeploy, downloads the revision and runs it. The instance needs an **IAM instance profile** that lets it read the revision, and CodeDeploy needs a **service role** to find and act on your resources. Lambda and ECS deployments use no agent.

Tags can be arranged in **tag groups**. With one group, an instance needs any one of its tags. With several groups, an instance must meet the criteria of every group.

Several deployment groups let one application move through stages: deploy a revision to the group tagged `Test`, then the same revision to `Production`.

## In-place or blue/green

An **in-place** deployment reuses the instances. On each one, the application is stopped, the new revision installed, then started and validated. With a load balancer in the group, the instance is deregistered while this happens.

A **blue/green** deployment installs the revision on a **replacement** set of instances and moves the load balancer to them. CodeDeploy can create the replacements by copying an Auto Scaling group, or you can name them yourself. You choose whether to reroute immediately or wait so you can test; if you do not reroute before a wait period ends, the deployment stops. Afterwards the original instances are terminated or kept. Keeping them makes going back fast. Blue/green works with **EC2 only**, not on-premises servers.

## Deployment configurations

The configuration sets the **minimum healthy hosts**, a number or percentage that must stay available. Three are predefined, and you can define your own.

| Configuration | Behavior | Deployment succeeds if |
| --- | --- | --- |
| `CodeDeployDefault.OneAtATime` | One instance at a time | All succeed; with several instances, the last may fail |
| `CodeDeployDefault.HalfAtATime` | Up to half at a time | At least half succeed |
| `CodeDeployDefault.AllAtOnce` | As many as possible | At least one succeeds |

`OneAtATime` is the default when you name none. Fractions count against you with `HalfAtATime`: with nine instances it updates up to four at a time, and five must succeed.

`AllAtOnce` is quick and tolerant in a dangerous way: a deployment can report success while most instances failed.

With a custom value, the number updated together is the total minus the minimum healthy. Ten instances with a minimum of 9 are updated one at a time; with a minimum of 3, seven go first and then three. Percentages are **rounded up**, so 95 percent of 10 means 10, nothing can be taken down, and the deployment fails immediately. Stopped instances count against the minimum just as failed ones do. In a blue/green deployment the value applies to the replacement instances. The originals have a stricter rule: if even one fails to deregister from the load balancer, the deployment is marked as failed.

CodeDeploy updates instances that are currently unhealthy before the healthy ones, so a redeployment tries to repair first.

## The AppSpec file

For servers the AppSpec file is always YAML. `files` maps what to copy where, an optional `permissions` section sets permissions on the copied files (Linux and macOS), and `hooks` lists the scripts to run at each lifecycle event.

```yaml
version: 0.0
os: linux
files:
  - source: app
    destination: /opt/myapp
hooks:
  ApplicationStop:
    - location: scripts/stop.sh
      timeout: 120
  AfterInstall:
    - location: scripts/configure.sh
      timeout: 180
  ApplicationStart:
    - location: scripts/start.sh
      timeout: 120
  ValidateService:
    - location: scripts/smoke_test.sh
      timeout: 300
```

Script locations are relative to the root of the revision. The scripts of an event run one after another in the listed order, and an exit code of 0 means success. `timeout` defaults to 3600 seconds, which is also the most that all the scripts of one event may take together. `runas` picks the user on Amazon Linux and Ubuntu; Windows does not support it.

## The lifecycle events

For one instance, the application events run in this order:

1. **`ApplicationStop`**: shut down the running application.
2. `DownloadBundle`: the agent fetches the revision (no scripts).
3. **`BeforeInstall`**: preparation, such as a backup of the current version.
4. `Install`: the agent copies the files (no scripts).
5. **`AfterInstall`**: configuration and file permissions.
6. **`ApplicationStart`**: start the services.
7. **`ValidateService`**: check that the deployment works.

With a load balancer, traffic events surround them. `BeforeBlockTraffic` and `AfterBlockTraffic` run around deregistration, and `BeforeAllowTraffic` and `AfterAllowTraffic` around registration. `BlockTraffic` and `AllowTraffic` themselves cannot run scripts.

**`ApplicationStop` is different.** It runs before the new revision is downloaded, so it uses the AppSpec file and scripts of the **last successfully deployed** revision. It therefore does not run on an instance's first deployment, and a fault in that old script is not repaired by putting a corrected one in the new revision. That run still uses the old copy, and so does every later one until a deployment succeeds. If the old script itself is broken, sending new revisions does not get past it.

### Which instances run which hooks

In a blue/green deployment the two sides do different work. **Replacement** instances run the application events and the allow-traffic hooks. **Original** instances run only the block-traffic hooks, because they are only being taken out of service. On a blue/green rollback the roles of the traffic hooks reverse: originals allow traffic, replacements block it.

## Scripts that behave

Scripts receive variables such as `DEPLOYMENT_GROUP_NAME`, `DEPLOYMENT_ID` and `LIFECYCLE_EVENT`, so one revision can serve several groups:

```bash
#!/bin/bash
# scripts/configure.sh
set -euo pipefail
if [ "$DEPLOYMENT_GROUP_NAME" = "Staging" ]; then
  cp /opt/myapp/config/staging.env /opt/myapp/.env
else
  cp /opt/myapp/config/production.env /opt/myapp/.env
fi
```

This is a sketch with made-up file names. The working directory of a script depends on the operating system and agent setup, so use absolute paths. Let failures produce a non-zero exit code, and make `ValidateService` test something real; a script that always exits 0 lets a broken release through.

## Failures and new instances

CodeDeploy fails a deployment when healthy instances would drop below the minimum. A failed or stopped deployment may already have run scripts on some instances, so the fleet can be mixed. The deployment log on the instance and the CodeDeploy console show which event failed.

With Auto Scaling, an instance launched **during** a deployment can receive the previous revision. By default CodeDeploy then starts a follow-on deployment to bring such instances up to date.

## How the exam asks

- *"Keep at least a given number of instances serving during an in-place release."* A deployment configuration with that minimum healthy value.
- *"Run a check after the application starts and fail the release if it does not respond."* A `ValidateService` script that exits non-zero.
- *"Finish in-flight work before the instance leaves the load balancer."* `BeforeBlockTraffic`.
- *"The deployment fails at `ApplicationStop` although the script was fixed."* The old revision's script is the one running.
- *"Where do the deployment instructions go?"* In the AppSpec file at the root of the revision.
- **Trap:** using blue/green for on-premises servers. It is EC2 only.
- **Trap:** putting scripts under `Install` or `DownloadBundle`. They are reserved for the agent.
- **Trap:** trusting a successful `AllAtOnce` deployment to mean every instance was updated.
- **Trap:** forgetting the agent or the instance profile when new instances take no deployments.

## Recap

- Application, deployment group, revision with AppSpec, deployment configuration; an agent on each server.
- In-place reuses instances; blue/green replaces them and is EC2 only.
- Predefined configurations: one at a time (default), half, all at once.
- `ApplicationStop`, `BeforeInstall`, `AfterInstall`, `ApplicationStart`, `ValidateService`, with traffic hooks around them.
- `ApplicationStop` comes from the last successful revision.

## Sources

- [What is CodeDeploy?](https://docs.aws.amazon.com/codedeploy/latest/userguide/welcome.html)
- [CodeDeploy primary components](https://docs.aws.amazon.com/codedeploy/latest/userguide/primary-components.html)
- [Deployments on an EC2/On-Premises compute platform](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-server.html)
- [Working with deployment configurations in CodeDeploy](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-configurations.html)
- [CodeDeploy instance health](https://docs.aws.amazon.com/codedeploy/latest/userguide/instances-health.html)
- [CodeDeploy AppSpec files](https://docs.aws.amazon.com/codedeploy/latest/userguide/application-specification-files.html)
- [AppSpec 'hooks' section](https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html)
- [AppSpec file example](https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-example.html)
- [Configure advanced options for a deployment group](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-groups-configure-advanced-options.html)
