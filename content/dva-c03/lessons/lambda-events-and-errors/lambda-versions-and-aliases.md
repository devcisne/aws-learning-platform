## The problem with deploying in place

Every time you deploy code, you overwrite the function's unpublished version, **`$LATEST`**. A trigger pointed at the plain function gets the new code on its next event. There is no stable thing to test against and nothing to go back to. Versions and aliases solve this.

## Versions

**Publishing** a version takes a snapshot of `$LATEST`, code and configuration together, and numbers it. After that the code, runtime, architecture, memory, layers, environment variables and most other settings are **immutable**. To change any of them you edit `$LATEST` and publish again.

```bash
aws lambda publish-version --function-name checkout
```

Rules that come up in scenarios:

- Numbers only increase and are never reused, even if you delete and recreate the function.
- Lambda creates a new version only if something changed since the last one.
- Some operational settings, such as reserved concurrency, do not count as a change and do not require publishing.
- A published version can still be configured with triggers, destinations, provisioned concurrency, asynchronous invocation settings and database proxies.
- Each version uses code storage, so delete versions you no longer need.

Freezing environment variables has a practical meaning: a version that was tested with one table name keeps that table name. Changing the value means a new version.

## Qualified and unqualified ARNs

A **qualified** ARN ends with a suffix that names a version or alias:

```
arn:aws:lambda:us-east-2:123456789012:function:checkout:42
```

An **unqualified** ARN has no suffix. Invoking it runs `$LATEST`. This is true for event source mappings too: a mapping or trigger that uses the plain function ARN follows whatever was deployed last.
## Aliases

An **alias** is a named pointer to a version, such as `prod` or `test`, that you can move. Callers and event sources use the alias ARN and never change. You change which version is behind it.

```bash
aws lambda create-alias --function-name checkout \
  --name prod --function-version 7

# Release version 8
aws lambda update-alias --function-name checkout \
  --name prod --function-version 8

# Roll back
aws lambda update-alias --function-name checkout \
  --name prod --function-version 7
```

A rollback is a pointer change, with no rebuild or upload, and brings back the code and configuration captured in that version.

Aliases also make permissions and event sources simpler. A resource-based policy can apply to a function, a version or an alias, so you can allow a caller to invoke `prod` and nothing else. For an S3 trigger, use the alias ARN both in the notification configuration and in the permission statement. If you point the source at the alias but grant permission on a different ARN, the invocation is not allowed by that statement.

Asynchronous error handling follows the same addressing. Retry attempts, event age and destinations can be configured on the function, on a version or on an alias, so set them for the ARN that your event source actually uses. A `prod` alias can send its failures to a different target than `test`.

Environments are a natural use: a `test` alias on a new version and a `prod` alias on the proven one, each with its own callers.

## Weighted aliases

An alias can split its traffic between **two** versions. This is a **canary** release: a small share of requests reaches the new version while the rest stay on the old one, so a defect affects few users and is quick to undo. A blue/green release, by comparison, moves all traffic at once.

```bash
# prod stays on version 7; 5 percent goes to version 8
aws lambda update-alias --function-name checkout \
  --name prod --function-version 7 \
  --routing-config AdditionalVersionWeights={"8"=0.05}
```

The weight is the share of the **additional** version; the primary receives the remainder. When version 8 has proven itself, point the alias at it and clear the routing:

```bash
aws lambda update-alias --function-name checkout \
  --name prod --function-version 8 \
  --routing-config AdditionalVersionWeights={}
```

To roll back, clear the routing and leave the alias on version 7.

Both versions must meet all of these:

- the **same execution role**;
- the **same dead-letter queue configuration**, or none;
- both **published**: an alias with weights cannot use `$LATEST`.

The first rule catches a common case: if the new code needs a new permission, you cannot give version 8 a different role for the canary. Add the permission to the shared role.

The split is **probabilistic**. With little traffic, the observed percentage can differ a lot from the configured one, so ten test requests prove nothing about a 5 percent weight.

If the function uses provisioned concurrency, a split can cause **spillover** invocations, ones that do not fit in the pre-initialized environments. Configure more provisioned concurrency while routing is active. Provisioned concurrency itself is covered in "Concurrency, scaling and throttling".

## Seeing which version ran

A canary is only useful if you can compare the two versions.

- Every invocation writes a `START` line to CloudWatch Logs with the version number.
- A synchronous response includes the header `x-amz-executed-version`; the CLI shows it as `ExecutedVersion`.
- For alias invocations, the `ExecutedVersion` dimension splits the CloudWatch metrics by version.

```
START RequestId: 1dh194d3759ed-4v8b-a7b4-1e541f60235f Version: 8
```

## Shifting traffic automatically

Moving weights by hand and watching graphs is slow. AWS SAM with CodeDeploy does it for you: it publishes a new version when the code changes, moves an alias in steps, and manages rollback. The weighted alias is the mechanism underneath. This template is a sketch: `CheckoutErrorsAlarm` is a CloudWatch alarm that you define.

```yaml
Transform: AWS::Serverless-2016-10-31
Resources:
  Checkout:
    Type: AWS::Serverless::Function
    Properties:
      Handler: index.handler
      Runtime: nodejs24.x
      AutoPublishAlias: live
      DeploymentPreference:
        Type: Linear10PercentEvery2Minutes
        Alarms:
          - !Ref CheckoutErrorsAlarm
```

`AutoPublishAlias` creates the alias `live` and keeps it on each newly published version. `DeploymentPreference` sets the pace: here another 10 percent moves every two minutes. `Alarms` is what makes the rollback automatic when errors rise: if a listed alarm fires during the shift, CodeDeploy moves the traffic back. CodeDeploy, its deployment configurations and rollback strategies are covered in "Release strategies and rollback".

Event sources must use the alias for any of this to matter. A trigger left on the unqualified ARN keeps running `$LATEST`, whatever the alias says.

## How the exam asks

- *"Release new code without updating the event sources."* Point them at an alias once, then move the alias.
- *"Send a small percentage of traffic to the new code."* A weighted alias, with no change to callers.
- *"Restore the previous code as fast as possible."* Move the alias back.
- *"Gradual shift with automatic rollback, defined in the template."* SAM `AutoPublishAlias` with `DeploymentPreference` and its `Alarms`.
- *"Creating the weighted alias fails."* Check the roles, the DLQ settings and that neither target is `$LATEST`.

The traps:

- Editing a published version. It cannot be done; publish a new one.
- Expecting a weighted alias to hold three versions.
- Invoking the unqualified ARN and expecting the alias's routing to apply.
- Judging a canary from a handful of requests.

## Recap

- `$LATEST` is mutable; a published version is an immutable snapshot of code and configuration.
- An alias is a movable pointer, and the stable address for callers, triggers and permissions.
- Weighted aliases split traffic between two published versions with the same role and DLQ setup.
- The split is probabilistic; check the executed version.
- SAM and CodeDeploy automate the shift and the rollback.

## Sources

- [Manage Lambda function versions](https://docs.aws.amazon.com/lambda/latest/dg/configuration-versions.html)
- [Create an alias for a Lambda function](https://docs.aws.amazon.com/lambda/latest/dg/configuration-aliases.html)
- [Implement canary deployments using a weighted alias](https://docs.aws.amazon.com/lambda/latest/dg/configuring-alias-routing.html)
- [Process Amazon S3 event notifications with Lambda](https://docs.aws.amazon.com/lambda/latest/dg/with-s3.html)
- [Resource-based policies in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/access-control-resource-based.html)
- [Best practices for working with Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)
