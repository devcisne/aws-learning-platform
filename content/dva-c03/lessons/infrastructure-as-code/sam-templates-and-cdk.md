## Two ways to write less

A serverless API in plain CloudFormation needs functions, roles, permissions, an API, stages and more, all spelled out. **AWS SAM** and the **AWS CDK** both shorten this, and both still deploy through CloudFormation, so stacks, change sets and rollback work as in the earlier lessons.

| | AWS SAM | AWS CDK |
|---|---|---|
| You write | YAML or JSON templates | Code in a programming language |
| Focus | Serverless applications | Any AWS resources |
| Becomes CloudFormation by | A transform | Synthesis |

## SAM templates and the transform

A SAM template is a CloudFormation template with `Transform: AWS::Serverless-2016-10-31`. That line is required: it tells CloudFormation to expand the shorthand. Only `Transform` and `Resources` are mandatory, and you can mix SAM resources with ordinary CloudFormation ones.

```yaml
Transform: AWS::Serverless-2016-10-31
Globals:
  Function:
    Runtime: nodejs24.x
    Environment:
      Variables:
        LOG_LEVEL: info
Resources:
  Orders:
    Type: AWS::Serverless::SimpleTable
  GetOrder:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: src/
      Handler: get.handler
      Environment:
        Variables:
          TABLE_NAME: !Ref Orders
      Policies:
        - DynamoDBReadPolicy:
            TableName: !Ref Orders
      Events:
        Api:
          Type: HttpApi
          Properties:
            Path: /orders/{id}
            Method: GET
```

From this, the transform generates real resources:

- `AWS::Lambda::Function` for the function, plus an execution role with the logical ID `GetOrderRole` because no `Role` was given. That is its name inside the template, not the IAM role name, so do not build an ARN from it.
- An HTTP API (`ServerlessHttpApi`) because an `HttpApi` event names no API, and the permission that lets it invoke the function. An `Api` event without `RestApiId` creates a REST API (`ServerlessRestApi`) the same way.
- A table for the `SimpleTable`.

Other events generate their own wiring: queue and stream events create an event source mapping, schedules an EventBridge rule. Those logical IDs are what you use when you need to refer to a generated resource. `!Ref` on a SAM function gives the function name, and `!GetAtt GetOrder.Arn` its ARN.

**Policy templates** such as `DynamoDBReadPolicy` or `SQSPollerPolicy` grant access scoped to the resource you name, instead of a broad managed policy. A template that takes no values still needs an empty object, as in `- CloudWatchPutMetricPolicy: {}`. **Connectors** are the other way to grant access: you name a destination resource and the permissions, such as `Read`, and SAM writes the policy.

`Policies` adds to the role SAM generates. If you set `Role` to your own role, **`Policies` is ignored**, so a function can be denied access that the template appears to grant. Put those permissions on your role instead.

The example's `GET /orders/{id}` route defines no authorizer, so it is for illustration only; `sam deploy --guided` asks you to confirm when a function may lack authorization. Authorizers are covered in the API Gateway topic.

**Globals** holds properties shared by functions, APIs and a few other SAM types. A resource's value replaces a global string or number, map entries such as environment variables are **merged** (the resource wins on the same key), and lists are **added** together, global entries first. A resource cannot remove something set globally. Above, `GetOrder` ends up with both `LOG_LEVEL` and `TABLE_NAME`.

`AutoPublishAlias` publishes a version and moves an alias, and pairs with gradual deployments (see the versions and aliases lesson). By default a new version is published only when the code, `Environment`, `MemorySize` or `SnapStart` changes; `AutoPublishAliasAllProperties: true` widens that to any property of the function. One catch: SAM decides whether to publish by comparing the property values as written in the template, so a `!Ref` looks unchanged even when what it points to has changed. If only a **parameter value** changes, no new version is published and the alias stays put. Adding the `AWS::LanguageExtensions` transform *before* the SAM one makes references resolve first.

`sam deploy` uploads the code, creates a change set and deploys a stack. `sam deploy --guided` asks for settings, including whether to confirm each change set, and saves them in `samconfig.toml`. Building packages is covered in "Lambda packaging".

Parameters work as in CloudFormation. `sam deploy --guided` prompts for them, and values passed with `--parameter-overrides` or kept in the configuration file take precedence over what the template says. SAM cannot resolve every intrinsic function by itself, for example in `CodeUri`; the same language extensions transform helps there.

## CDK: apps, stacks and constructs

With the CDK you define infrastructure in TypeScript, JavaScript, Python, Java, C# or Go, with loops, conditions and reusable classes. Three terms:

- A **construct** is a building block representing one or more resources. It takes a `scope` (its parent), an `id` unique within that scope, and properties.
- A **stack** is a construct that is deployed as one CloudFormation stack.
- An **app** is the root that holds the stacks.

Library constructs come in levels. **L1** (names starting with `Cfn`) map one to one to CloudFormation resources. **L2** also describe one resource but add sensible defaults and helper methods. **L3**, or patterns, assemble several resources into a working design.

```javascript
const { App, Stack } = require("aws-cdk-lib");
const lambda = require("aws-cdk-lib/aws-lambda");
const s3 = require("aws-cdk-lib/aws-s3");

class ReportStack extends Stack {
  constructor(scope, id, props) {
    super(scope, id, props);
    const bucket = new s3.Bucket(this, "Reports", { versioned: true });
    const reader = new lambda.Function(this, "Reader", {
      runtime: lambda.Runtime.NODEJS_24_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset("lambda"),
      environment: { BUCKET: bucket.bucketName },
    });
    // Generates the IAM policy for this function and this bucket
    bucket.grants.read(reader);
  }
}

new ReportStack(new App(), "Reports");
```

The `grants.read` call shows what L2 constructs buy you: you state the intent and the library writes the policy. **Composition** is how you build your own abstractions. A class that extends `Construct` can create a table with the backup and scaling settings your company requires, and other teams use it like any library package, getting improvements when they update it. Expose what callers need, such as the table or a topic, as properties of the class.

## Synthesize, bootstrap, deploy

**Synthesis** (`cdk synth`) runs your code and writes CloudFormation templates and assets, the *cloud assembly*, to `cdk.out`. `cdk deploy` synthesizes if needed and by default deploys through a change set.

**Bootstrapping** (`cdk bootstrap`) prepares an environment, meaning one account and one Region, with a stack named `CDKToolkit`: an S3 bucket for files, an ECR repository for images and IAM roles for deployment. Do it once per environment. Without it, only small stacks with no assets can deploy.

Logical IDs are generated from the construct's **path** in the tree plus a hash. Renaming a construct or moving it into another scope changes the logical ID, so CloudFormation sees a new resource and not the old one. For a table that matters.

Because synthesis runs your code, use an `if` statement to decide what exists. CloudFormation parameters are discouraged in CDK: their values are unknown until deployment. References between stacks of one app are wired for you, and the deployment order with them.

For development, `--hotswap` updates things such as function code directly through service APIs. Changes that cannot be hotswapped are **ignored**, with a message; use `--hotswap-fallback` to deploy those through CloudFormation instead. Hotswapping deliberately creates drift, so keep it out of production.

By default, `cdk deploy` also stops for manual approval when a change broadens permissions or security group rules (`--require-approval broadening`). A failed deployment rolls back unless you pass `--no-rollback`, and `--rollback-trigger-alarm-arns` attaches the alarm-based rollback from the rollback lesson. Add `--monitoring-time-minutes` to keep watching after the deployment completes: its default of 0 watches the alarms only while the deployment is in progress.

## How the exam asks

- *"Define serverless resources with the least template code."* A SAM template.
- *"Define infrastructure with familiar programming languages and reusable components."* The CDK.
- *"Grant a function read access to one table in a SAM template."* A policy template.
- *"First CDK deployment to a new Region fails."* Bootstrap that environment.

The traps:

- Leaving out the `Transform` line.
- Expecting a resource to delete a `Globals` property.
- Thinking the CDK bypasses CloudFormation; it generates templates for it.
- Refactoring constructs without checking the logical IDs that change.

## Recap

- SAM is CloudFormation plus a transform; one SAM resource can generate several.
- `Globals` merges maps, appends lists and replaces single values.
- CDK: app, stacks, constructs (L1, L2, L3), then synth and deploy.
- Bootstrap once per account and Region.

## Sources

- [How AWS SAM works](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/what-is-sam-overview.html)
- [AWS SAM template anatomy](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-specification-template-anatomy.html)
- [Globals section of the AWS SAM template](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-specification-template-anatomy-globals.html)
- [AWS::Serverless::Function](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-resource-function.html)
- [Resources generated for AWS::Serverless::Function](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-specification-generated-resources-function.html)
- [AWS SAM policy templates](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-policy-templates.html)
- [Introduction to deploying with AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-deploy.html)
- [What is the AWS CDK?](https://docs.aws.amazon.com/cdk/v2/guide/home.html)
- [AWS CDK apps](https://docs.aws.amazon.com/cdk/v2/guide/apps.html)
- [AWS CDK stacks](https://docs.aws.amazon.com/cdk/v2/guide/stacks.html)
- [AWS CDK constructs](https://docs.aws.amazon.com/cdk/v2/guide/constructs.html)
- [Configure and perform CDK stack synthesis](https://docs.aws.amazon.com/cdk/v2/guide/configure-synth.html)
- [AWS CDK bootstrapping](https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping.html)
- [cdk deploy](https://docs.aws.amazon.com/cdk/v2/guide/ref-cli-cmd-deploy.html)
