## Templates and stacks

**Infrastructure as code** means describing resources in files that you version and review, then letting a service create them. In AWS that service is **CloudFormation**. You write a **template**, a YAML or JSON text file, and CloudFormation builds a **stack** from it: the set of resources that you create, update and delete as one unit.

CloudFormation turns the template into service API calls, so whoever deploys needs permission for what gets created. It works out which resources depend on which, provisions independent ones in parallel, and reports the stack complete when all of them are done. Before provisioning, it validates the template for errors such as invalid property syntax or a resource name conflict.

## The sections of a template

Only `Resources` is required. The others make one template usable in more than one place.

| Section | What it holds |
|---|---|
| `Parameters` | Values supplied when the stack is created or updated |
| `Mappings` | A fixed lookup table |
| `Conditions` | True or false tests that switch things on and off |
| `Resources` | The resources to create (required) |
| `Outputs` | Values the stack hands back |
| `Transform` | Macros that process the template, including AWS SAM |

There are also `Description`, `Metadata` and `Rules`, which validates parameter values or combinations of them.

Each resource has a **logical ID**, a `Type` such as `AWS::S3::Bucket`, and usually `Properties`. The logical ID is the name you choose. Other parts of the template refer to the resource by it, and so do stack events, stack policies and rollback operations. The **physical ID** is the real identifier AWS assigns, such as a bucket name. If you do not name a bucket yourself, CloudFormation generates a unique name from the stack name, the logical ID and a random part. Leaving names out is what lets two stacks from one template live side by side.

## Parameters and pseudo parameters

A parameter needs a `Type`: `String`, `Number`, a list type, an AWS-specific type such as a VPC ID, or a Systems Manager type. A `Default` is used when no value is given. Without one, the caller must supply it or the stack is not created. `AllowedValues`, `AllowedPattern` and length or range limits reject bad input early.

A Systems Manager parameter type is worth knowing: you pass the *key* of a Parameter Store entry, and CloudFormation fetches its latest value when the stack is created or updated. Changing the entry does not by itself change a running stack. That suits values that change outside the template, such as the newest machine image ID.

`NoEcho: true` masks a value as asterisks when the stack is described. It is not a secret store. It does not mask anything you copy into `Outputs` or `Metadata`, and a value used as part of a resource's identifier can show up in plain text. For passwords, keep the secret in Secrets Manager or Parameter Store and have the template refer to it with a **dynamic reference**, a `{{resolve:...}}` string, so the value is never in the template.

**Pseudo parameters** are values CloudFormation provides without declaration, among them `AWS::Region`, `AWS::AccountId`, `AWS::StackName` and `AWS::Partition`. Use them instead of hard-coding, so that the same file works in another account or Region.

### Lists and numbers

Two parameter behaviors surprise people. A `Number` parameter is validated as a number, but `Ref` hands it to the rest of the template as a string. A `CommaDelimitedList` turns one input such as `test, dev, prod` into a list, with the spaces around each item trimmed. `Fn::Select` picks an item by position, counting from zero.

```yaml
Parameters:
  Zones:
    Type: CommaDelimitedList
    Default: "us-west-2a, us-west-2b"
  VpcId:
    Type: AWS::EC2::VPC::Id
Resources:
  SubnetA:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref VpcId
      CidrBlock: 10.0.1.0/24
      AvailabilityZone: !Select [0, !Ref Zones]
```

The AWS-specific type on `VpcId` lets the console offer a list of VPCs that exist, which is safer than a free-text field.

## Intrinsic functions

Many values do not exist until deployment, such as the ARN of a queue the stack is about to create. **Intrinsic functions** compute them. YAML has short forms like `!Ref`.

| Function | Returns |
|---|---|
| `Ref` | A parameter's value, or a resource's main identifier |
| `Fn::GetAtt` | A named attribute of a resource, such as `Arn` |
| `Fn::Sub` | A string with `${...}` placeholders filled in |
| `Fn::Join`, `Fn::Select` | A joined string, or one item of a list |

What `Ref` returns for a resource depends on its type. For most it is the physical name, but for an SNS topic it is the ARN. When you need an attribute that `Ref` does not give, use `Fn::GetAtt`.

```yaml
Parameters:
  Stage:
    Type: String
    AllowedValues: [dev, prod]
Resources:
  Uploads:
    Type: AWS::S3::Bucket
Outputs:
  BucketDomain:
    Value: !GetAtt Uploads.DomainName
  ReadArn:
    # Sub mixes literal text, a pseudo parameter and a Ref in one string
    Value: !Sub "arn:${AWS::Partition}:s3:::${Uploads}/*"
  Label:
    Value: !Join ["-", [!Ref "AWS::StackName", !Ref Stage]]
```

Referring to another resource also creates a dependency, so CloudFormation creates the referenced one first.

## Mappings and conditions

A **mapping** is a two-level lookup read with `Fn::FindInMap`. The classic use is a value that differs by Region. Mappings must be literal: no parameters, pseudo parameters or functions inside them. The lookup keys, though, can come from functions.

A **condition** is a named test built with `Fn::Equals`, `Fn::And`, `Fn::Or` or `Fn::Not`. It can look at parameters, pseudo parameters, mapping values and other conditions, but not at resources or their attributes: conditions are evaluated before anything is modified. Attach `Condition:` to a resource or output to create it only when true, or use `!If` to pick between two property values. Returning `AWS::NoValue` from `!If` removes the property altogether, which is different from setting it to an empty string.

```yaml
Parameters:
  Env:
    Type: String
    AllowedValues: [dev, prod]
Mappings:
  Retention:
    dev:
      Days: 1
    prod:
      Days: 14
Conditions:
  IsProd: !Equals [!Ref Env, prod]
Resources:
  Jobs:
    Type: AWS::SQS::Queue
    Properties:
      MessageRetentionPeriod: !If [IsProd, 1209600, !Ref "AWS::NoValue"]
  ProdOnlyQueue:
    Type: AWS::SQS::Queue
    Condition: IsProd
  Logs:
    Type: AWS::Logs::LogGroup
    Properties:
      RetentionInDays: !FindInMap [Retention, !Ref Env, Days]
```

Conditions are re-evaluated on every stack update. A resource whose condition turns false is **deleted**. So changing a parameter on a running stack can remove things, which is a reason to preview updates, covered in the next lessons. You also cannot update only the conditions: the update must add, change or delete a resource.

## How the exam asks

- *"One template for several environments."* Parameters for what the caller chooses, conditions for what exists only in some of them.
- *"A value that depends on the Region, without asking the user."* A mapping read with `AWS::Region`, or a Systems Manager parameter type when the value changes over time.
- *"Get the ARN of a resource in this template."* `Fn::GetAtt`, unless `Ref` already returns the ARN for that type.
- *"The template must not contain the database password."* A dynamic reference to a stored secret.

The traps:

- Assuming `Ref` always returns an ARN, or always a name. It depends on the resource type.
- Treating `NoEcho` as encryption or secret storage.
- Putting a parameter or function inside `Mappings`.
- Writing a condition that tests a resource attribute.
- Hard-coding an account ID, Region or bucket name, which breaks reuse.

## Recap

- A template describes resources; a stack is the unit that is created, updated and deleted.
- Only `Resources` is required.
- `Ref` gives the main identifier, `Fn::GetAtt` other attributes, `Fn::Sub` builds strings.
- Parameters take input, mappings hold fixed tables, conditions switch resources and properties.
- A condition that turns false on update deletes the resource.

## Sources

- [How CloudFormation works](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-overview.html)
- [CloudFormation template sections](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/template-anatomy.html)
- [CloudFormation template Resources syntax](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/resources-section-structure.html)
- [CloudFormation template Parameters syntax](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/parameters-section-structure.html)
- [Get AWS values using pseudo parameters](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/pseudo-parameter-reference.html)
- [CloudFormation template Mappings syntax](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/mappings-section-structure.html)
- [CloudFormation template Conditions syntax](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/conditions-section-structure.html)
