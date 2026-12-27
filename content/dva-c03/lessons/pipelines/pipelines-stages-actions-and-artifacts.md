## The shape of a pipeline

AWS CodePipeline models your release process as a **pipeline**: a series of **stages**, each made of **actions**, that a change travels through. A stage is a logical unit that isolates an environment and limits how many changes are in it at once, so you typically have a stage to fetch source, one to build and test, and one per deployment environment.

Each action has one of six types: `source`, `build`, `test`, `deploy`, `approval` and `invoke`. Actions in a stage run in series or in parallel, which their `runOrder` setting controls. The point between two stages is a **transition**.

An **execution** is one set of changes being released, with its own ID. It moves through the stages in order. A stage succeeds only when all of its actions succeed. If one fails, the execution does not move on, and the stage is unlocked for others.

## Artifacts: how actions hand over work

Actions do not share a disk. They pass files through **artifacts** stored in an Amazon S3 **artifact bucket**, which CodePipeline zips and transfers as each action needs. The source action produces an output artifact (your code), the build action takes it as input and produces its own output (the built application), and the deploy action takes that.

The rules follow from this hand-over:

- Every output artifact in the pipeline has a **unique name**.
- Every input artifact must match the output artifact of an **earlier** action. It does not have to be the action immediately before; a late stage can consume what an early stage produced.
- One artifact can be used by several actions.
- The artifact bucket must be in the pipeline's account and Region. If an action runs in another Region, you need one artifact bucket in **each** Region where actions execute. The console configures these for you; with the CLI you provide them.
- The artifact bucket is not the same bucket as an S3 bucket that serves as your source.

This sketch shows the wiring, with most required fields left out:

```yaml
# Sketch: names link one action's output to another's input
stages:
  - name: Source
    actions:
      - name: ApplicationSource
        outputArtifacts:
          - name: SourceOutput
  - name: Build
    actions:
      - name: Build
        inputArtifacts:
          - name: SourceOutput
        outputArtifacts:
          - name: BuildOutput
```

A deploy action that lists `SourceOutput` instead of `BuildOutput` would deploy the unbuilt code. When a scenario says the deployed package is missing compiled files or dependencies, check which artifact the deploy action consumes.

## What starts an execution

A **trigger** is an event that starts the pipeline. You can always start one by hand, and a scheduled Amazon CloudWatch Events (EventBridge) rule can start one too. The automatic ones depend on the source:

- For **CodeCommit** and **S3** sources, event rules are the recommended way to detect changes.
- For third-party Git providers such as GitHub, GitLab or Bitbucket, the pipeline uses webhook triggers with optional **filters**.

Filters let one pipeline react to only part of what happens in a repository:

| Trigger | You can filter on | Commit that is used |
| --- | --- | --- |
| Push | Branches, file paths, Git tags | The branch pushed to |
| Pull request (opened, updated, closed (merged)) | Destination branches, file paths | The source branch of the pull request |

A file path filter is how a repository with several projects starts only the affected project's pipeline. A tag filter is how you release only when someone creates a tag such as `release-v1`. If the same pattern is both included and excluded, the exclusion wins.

```yaml
# Sketch: pushes to release branches that touch projectA
# (the trigger's provider field is left out)
triggers:
  - gitConfiguration:
      sourceActionName: ApplicationSource
      push:
        - branches:
            includes:
              - release/**
          filePaths:
            includes:
              - projectA/**
```

When trigger filters choose the branches, the `BranchName` field of the source action no longer drives automatic runs. It is only the default for a manual start. You can also start a run for a specific commit or object version with a **source revision override**. If a pipeline has several source actions, a change to one of them runs all of them again.

## Several changes at once: execution modes

A stage is **locked** while it processes an execution, so two executions never occupy the same stage. What happens to the ones that wait depends on the **execution mode**.

| Mode | Waiting executions | Requires |
| --- | --- | --- |
| `SUPERSEDED` (default) | A newer one replaces an older one that is waiting | Any pipeline |
| `QUEUED` | Processed one by one, in arrival order | Pipeline type V2 |
| `PARALLEL` | Nobody waits; executions are independent | Pipeline type V2 |

Superseding happens only **between** stages. An execution already inside a stage finishes it. That is why the default suits continuous delivery: if three commits arrive during a slow deployment, the middle one is skipped and the newest goes next.

Choose `QUEUED` when every change must go through, one after another. Choose `PARALLEL` for cases such as development environments where each feature branch deploys to its own targets. Parallel executions that share a target could overwrite each other, and stage rollback is not available in this mode.

Change the mode at a quiet moment. Switching away from `SUPERSEDED` or `QUEUED` cancels pending executions, and active ones are canceled once their running actions complete. Executions started in `PARALLEL` mode keep running after a switch.

## Controlling flow between stages

You can **disable a transition** to stop executions from entering a stage, for example to freeze production while staging keeps receiving changes. Executions already in later stages continue. While the transition is disabled, newer executions keep replacing the waiting one, so when you enable it only the **latest** continues. If a transition has been disabled for more than 30 days, the pipeline does not resume until it detects a new change or you run it again.

```bash
aws codepipeline disable-stage-transition --pipeline-name my-pipeline \
  --stage-name Production --transition-type Inbound --reason "Release freeze"
```

To stop an execution itself, you have two choices. **Stop and wait** lets the running actions finish and starts nothing else; it is the recommended one. **Stop and abandon** does not wait, but the service doing the work may carry on: an abandoned CloudFormation action can leave a stack update still running.

Stopping an execution unlocks its stage, and a waiting execution can then move straight in. If you do not want that, **disable the transition in front of the stage first**, then stop.

Editing has a similar effect to watch for. `update-pipeline` stops a run that is in progress, and you then start that revision again manually.

## Variables

Some actions produce **variables** that later actions can read. Give the producing action a **namespace**, then refer to a value as `#{Namespace.Key}` in a later action's configuration. A source action in the namespace `SourceVariables` exposes values such as `#{SourceVariables.CommitId}`, and `#{codepipeline.PipelineExecutionId}` identifies the run. Without a namespace, an action's variables cannot be referenced. You can also declare variables on the pipeline itself and override them for a single execution.

Use variables for small values such as a commit ID or an image tag, and artifacts for files.

## How the exam asks about this

- *Only changes under one folder, or only tagged releases, should start the pipeline.* Trigger filters on file paths or tags. Creating a separate repository or filtering inside the build is extra work.
- *Every commit must be deployed, in order.* `QUEUED` mode. The default can skip waiting executions.
- *An intermediate change never reached production.* It was superseded between stages, which is expected in the default mode.
- *Temporarily keep new changes out of production without editing the pipeline.* Disable the inbound transition. It needs no approver and no pipeline change.
- *A later action needs the commit ID.* A source variable with a namespace, not an artifact.
- *Traps.* A locked stage does not discard the newest change; older **waiting** ones are replaced. Re-enabling a transition does not replay every change that arrived meanwhile. A cross-Region action needs an artifact bucket in its Region too.

## Recap

- Stages hold actions; a stage processes one execution at a time.
- Actions pass files as named artifacts through an S3 bucket, one bucket per Region that runs actions.
- Triggers start pipelines; filters narrow them by branch, path, tag or pull request.
- `SUPERSEDED` skips waiting runs, `QUEUED` keeps all of them, `PARALLEL` runs them side by side.
- Disable a transition to hold changes; namespaces make variables readable downstream.

## Sources

- [Concepts](https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts.html)
- [How pipeline executions work](https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html)
- [Input and output artifacts](https://docs.aws.amazon.com/codepipeline/latest/userguide/welcome-introducing-artifacts.html)
- [Add trigger with code push or pull request event types](https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-filter.html)
- [Set or change the pipeline execution mode](https://docs.aws.amazon.com/codepipeline/latest/userguide/execution-modes.html)
- [Working with stage transitions](https://docs.aws.amazon.com/codepipeline/latest/userguide/transitions.html)
- [Working with variables](https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-variables.html)
