## Why split a template

One template for a whole system works until it does not: the file becomes hard to read, every change risks everything, and the same block gets copied between projects. A stack also has a limit of 500 resources.

There are two ways to split, and they answer different questions.

- **Independent stacks that share values**: parts with different owners or lifecycles, such as a network and the applications that run in it.
- **Nested stacks**: one deployable thing assembled from reusable pieces.

## Outputs

The `Outputs` section is how a stack publishes values: a bucket name, an API URL, a VPC ID. Each output has a `Value`, which can use intrinsic functions, and optionally a `Description`, a `Condition` and an `Export`. You read them in the console or with `describe-stacks`, once the stack operation has finished; they are not available while it is in progress.

Outputs are not masked. Never put a secret in one.

A sketch, where `Jobs` and `IsProd` are declared elsewhere in the template:

```yaml
Outputs:
  QueueUrl:
    Description: Address the producers send to
    Value: !Ref Jobs          # Ref on a queue declared in this template
    Condition: IsProd         # the output exists only when the condition is true
```

A condition on an output follows the same rule as on a resource: when it is false, the output is not created. That matters if the output names a resource that carries the same condition, since both appear or disappear together. A template can declare up to 200 outputs.

## Cross-stack references

To let another stack use a value, give the output an **export name**, and read it elsewhere with **`Fn::ImportValue`**.

The network stack:

```yaml
Resources:
  AppVpc:
    Type: AWS::EC2::VPC
    Properties:
      CidrBlock: 10.0.0.0/16
Outputs:
  VpcId:
    Value: !Ref AppVpc
    Export:
      # Stack name in the export keeps two copies of this stack apart
      Name: !Sub "${AWS::StackName}-VpcId"
```

An application stack:

```yaml
Parameters:
  NetworkStackName:
    Type: String
    Default: network
Resources:
  AppSecurityGroup:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: Application instances
      VpcId:
        Fn::ImportValue: !Sub "${NetworkStackName}-VpcId"
```

The exporting stack must exist first, because there is nothing to import before that. Plan on export and import for stacks in the same Region, as the documentation's walkthrough requires. To read outputs across accounts and Regions, CloudFormation has a different function, `Fn::GetStackOutput`, which needs no export.

Only outputs can be referenced, so the owner of the network stack decides exactly what others may depend on. `Ref` and `Fn::GetAtt` work only within a template: a logical ID in one stack means nothing in another.

## Nested stacks

A **nested stack** is a resource of type `AWS::CloudFormation::Stack` inside a **parent** template. It points to a child template with `TemplateURL`, passes values down through `Parameters`, and reads the child's outputs with `Fn::GetAtt`.

```yaml
Resources:
  Worker:
    Type: AWS::CloudFormation::Stack
    Properties:
      TemplateURL: ./worker.yaml   # a local path: package before deploying
      Parameters:
        MemorySize: 256
Outputs:
  WorkerArn:
    # worker.yaml must declare an output named LambdaArn
    Value: !GetAtt Worker.Outputs.LambdaArn
```

CloudFormation cannot read your disk. `aws cloudformation package` uploads the child template to S3 and writes a new parent template that points there.

```bash
aws cloudformation package --template-file parent.yaml \
  --s3-bucket amzn-s3-demo-bucket --output-template-file packaged.yaml
aws cloudformation deploy --template-file packaged.yaml \
  --stack-name jobs --capabilities CAPABILITY_IAM
```

The `--capabilities` flag is how you acknowledge that a template, including a nested one, creates IAM resources. Which value is needed depends on what the template creates; the nested-stack example in the documentation passes `CAPABILITY_NAMED_IAM`.

Nested stacks can contain further nested stacks. The top one is the **root stack**.

The resulting `packaged.yaml` matches your parent except that `TemplateURL` now holds an S3 address. You deploy that file, not the original. In a pipeline this is a natural pair of steps: package produces the artifact, deploy applies it.

A nested template is usually written to be reused, so it takes its differences as parameters and returns what callers need as outputs. For example, one `worker.yaml` can hold a function with its execution role, take `MemorySize` as a parameter and return the function ARN. Ten applications can then nest it with ten different sizes, and a fix to the role is made in one file. Each parent picks up the fix the next time it is updated with the new child template.

A value that one child needs from another passes through the parent: read it with `Fn::GetAtt` from the first and hand it as a parameter to the second.

```yaml
Resources:
  Queues:
    Type: AWS::CloudFormation::Stack
    Properties:
      TemplateURL: ./queues.yaml   # declares an output named QueueArn
  Worker:
    Type: AWS::CloudFormation::Stack
    Properties:
      TemplateURL: ./consumer.yaml # declares a parameter named QueueArn
      Parameters:
        # This reference also makes Queues deploy first
        QueueArn: !GetAtt Queues.Outputs.QueueArn
```

## Operating a hierarchy

Treat the hierarchy as one unit.

- **Update from the root**, not by editing a child directly. Only the resources that changed in the child templates are updated.
- A child stuck in a rollback holds up the root, which waits for it.
- Continuing a failed rollback on the root covers the children too.
- Drift detection on the root does not descend into nested stacks; run it on each.
- A nested stack counts as one resource in its parent and can hold up to 500 of its own.

## Choosing between them

| Situation | Better fit |
|---|---|
| A shared network used by many applications | Cross-stack reference |
| Different teams release the parts | Cross-stack reference |
| The same load balancer setup in many apps | Nested stack template |
| One application too large for one stack | Nested stacks |

A nested template shares the *definition*: each parent gets its own copy of the resources. An export shares the *resource itself*: every importer uses the same VPC.

## The same ideas in the CDK

The AWS CDK, introduced in the next lesson, offers both shapes. Stacks of one app can use each other's resources directly: the CDK creates the references and works out the deployment order. Its `NestedStack` construct produces a child template, and references between parent and child become parameters and outputs automatically. A nested stack is not deployed on its own, only through its parent. One warning from the documentation: changes to security posture are shown before deployment only for top-level stacks, not for nested ones.

## How the exam asks

- *"Several application stacks must use the VPC created by the network team's stack."* Export it from that stack and import it.
- *"Reuse the same resource configuration in many templates without copying it."* Nested stacks.
- *"The template has reached the resource limit of a stack."* Move groups of resources into nested stacks.
- *"Deployment fails because a referenced child template is a local file."* Package it first, so that it is uploaded to S3.

The traps:

- Using `Fn::GetAtt` with the logical ID of a resource in another, independent stack.
- Using `Fn::ImportValue` for an output that has no `Export`.
- Using nested stacks to share one existing resource between applications. Each parent would create its own.
- Updating a child stack directly, so that the root's record no longer describes it.

## Recap

- Outputs publish values; `Export` plus `Fn::ImportValue` shares them between independent stacks.
- Nested stacks reuse templates inside one parent: parameters go down, outputs come up.
- Update and roll back a hierarchy from its root.
- `package` uploads local child templates to S3.

## Sources

- [CloudFormation template Outputs syntax](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/outputs-section-structure.html)
- [Refer to resource outputs in another CloudFormation stack](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/walkthrough-crossstackref.html)
- [Split a template into reusable pieces using nested stacks](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-nested-stacks.html)
- [Continue rolling back an update](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-continueupdaterollback.html)
- [Detect unmanaged configuration changes with drift detection](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-stack-drift.html)
- [AWS CDK stacks](https://docs.aws.amazon.com/cdk/v2/guide/stacks.html)
