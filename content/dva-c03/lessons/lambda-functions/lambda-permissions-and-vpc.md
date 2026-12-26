## Two policies, two directions

Lambda questions about permissions come down to one thing: **who is acting, and on what**.

- When your *function* calls another AWS service, the function is the actor. Its permissions come from the **execution role**.
- When *someone else* (another service, account or organization) calls your function, your function is the resource. That access comes from a **resource-based policy** on the function.

| | Execution role | Resource-based policy |
| --- | --- | --- |
| Question it answers | What may this function do? | Who may invoke or manage this function? |
| Attached to | The function, as an IAM role it assumes | The function itself |
| Names a principal? | The role trusts the Lambda service | Yes: a service, account, role or organization |
| Typical example | Write to DynamoDB, send logs | Let S3 or another account invoke it |

Two policies are not the whole story when the caller is an IAM user or role. The IAM evaluation logic combines every applicable policy, and an explicit `Deny` anywhere wins. Within a single account, an `Allow` in either the caller's identity-based policy or the function's resource-based policy is enough for most resources. Cross-account requests are evaluated differently; the IAM page only says so and points to a separate page for them, so the IAM lessons are where that detail belongs.

### The execution role

An execution role is an IAM role that gives the function permission to use AWS services and resources. Lambda **assumes it for you** on each invocation, so your code does not call `sts:AssumeRole` to get it (your code can still assume other roles when it needs to). For this to work, the role's trust policy must name the Lambda service principal, `lambda.amazonaws.com`. The access keys the function runs with come from this role and are exposed in the reserved environment variables `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "lambda.amazonaws.com" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

The console's default role carries the `AWSLambdaBasicExecutionRole` managed policy, which gives basic permissions to write logs to CloudWatch Logs. Anything else the function does, such as updating a DynamoDB table, needs more permissions on this role. Grant only what the function needs. IAM Access Analyzer can read your CloudTrail logs over a period and generate a policy with only the permissions the function used.

### The resource-based policy

A resource-based policy is a JSON document of statements, each with a `Principal`, `Action`, `Effect` and `Resource` (and optionally `Sid` and `Condition`). Two ways to add it:

- **The full policy** (`PutResourcePolicy`): a complete document with multiple statements and principals, explicit `Deny`, and all IAM global condition keys, up to 20 KB. It **replaces** the existing policy.
- **Individual permissions** (`AddPermission`): one `Allow` statement at a time, with only a few condition keys (`aws:SourceArn`, `aws:SourceAccount`, `aws:PrincipalOrgID`). It **adds** to the existing policy.

AWS recommends the full policy. This one lets one S3 bucket in your account invoke a function:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "allow-s3-bucket",
      "Effect": "Allow",
      "Principal": { "Service": "s3.amazonaws.com" },
      "Action": "lambda:InvokeFunction",
      "Resource": "arn:aws:lambda:us-east-2:111122223333:function:my-function",
      "Condition": {
        "ArnLike": { "aws:SourceArn": "arn:aws:s3:::amzn-s3-demo-bucket" },
        "StringEquals": { "aws:SourceAccount": "111122223333" }
      }
    }
  ]
}
```

The conditions scope the grant to one named bucket owned by one account.

For asynchronous invocations Lambda checks the caller against this policy, queues the event, and later runs it as the `lambda.amazonaws.com` principal, checking the policy again. You need no `Allow` for that principal, but a `Deny` that matches it still applies. (Asynchronous invocation comes later, in "Lambda events and errors".)

## Reaching private resources: VPC attachment

By default a function runs in a VPC that Lambda owns and manages, with access to the public internet. It cannot reach private resources in your own VPC, such as an RDS database or an ElastiCache cluster. To fix that, **attach the function to your VPC** by giving it subnets and security groups.

```yaml
# AWS SAM
Properties:
  VpcConfig:
    SecurityGroupIds:
      - !Ref MySecurityGroup
    SubnetIds:
      - !Ref MySubnet1
      - !Ref MySubnet2
  Policies:
    - AWSLambdaVPCAccessExecutionRole
```

- Lambda creates a **Hyperplane elastic network interface** (ENI) for each distinct combination of subnets and security groups. Functions in the account that use the same combination share it. A new function stays in the `Pending` state, and cannot be invoked, until its ENI is ready. If a function is idle for 14 days, Lambda reclaims its unused ENIs and sets it to `Inactive`; the next invocation fails, and the function returns to `Pending` until an ENI is available again.
- Lambda needs EC2 permissions to manage those interfaces. The managed policy **`AWSLambdaVPCAccessExecutionRole`** on the execution role provides them. The console adds it automatically only when you create a new function there and attach it to a VPC; with the CLI or SAM, or when attaching an existing function, you add it yourself. The permissions are for creating the interfaces, and invoking the function does not depend on them. They are implicitly available to your function's code too. To prevent that, add a `Deny` for those EC2 actions conditioned on `lambda:SourceFunctionArn`, which matches only calls made by the function code.
- Connect the function to **private subnets** to reach private resources. A function cannot connect directly to a VPC with dedicated instance tenancy; peer it to a VPC with default tenancy.
- IAM policies can use the condition keys `lambda:VpcIds`, `lambda:SubnetIds` and `lambda:SecurityGroupIds` to require VPC-connected functions or to limit which subnets and security groups people may use.

## Internet access after attaching to a VPC

Once a function is attached to your VPC it can reach **only what that VPC can reach**. It loses the default internet access, so it cannot call a public API unless the VPC provides a path. The same holds for public AWS service endpoints: a VPC function needs either a NAT path or a VPC endpoint to call, say, SQS or Secrets Manager.

The path to the internet is:

1. Attach the function to **private** subnets.
2. Give those subnets a route for `0.0.0.0/0` to a **NAT gateway**.
3. Place the NAT gateway in a **public** subnet, one whose route table sends internet traffic to an **internet gateway**.

Connecting the function to a public subnet does **not** give it internet access or a public IP address. For IPv6 the private subnets route outbound traffic through an egress-only internet gateway; outbound IPv6 is off by default, needs dual-stack subnets, and is not supported for IPv6-only subnets.

## VPC endpoints

An endpoint is the alternative to a NAT gateway when the destination is an AWS service. Two kinds exist: a **gateway endpoint** (S3 and DynamoDB) is a route-table target that has no hourly charge, and an **interface endpoint** (AWS PrivateLink) puts a network interface in your subnets. The gateway-endpoint rule is general AWS knowledge, not drawn from the cached Lambda pages; the Lambda pages show the S3 gateway endpoint as the free default in their "Create VPC" workflow.

The Lambda page covers an **interface endpoint for Lambda** itself (`com.amazonaws.<region>.lambda`). It lets resources in your VPC call the Lambda API, for example `Invoke`, over the AWS network, with no internet gateway, NAT device, VPN or Direct Connect, and the callers need no public IP addresses.

- It is for calls **into** Lambda from your VPC. It does not give a VPC-attached function internet access.
- Use the private DNS option so SDK calls to the normal Lambda address resolve to the endpoint. It requires the VPC's DNS hostnames and DNS support attributes to be on.
- Lambda access through the endpoint has no extra charge, but standard PrivateLink pricing applies: an hourly charge per endpoint per Availability Zone, plus data processed.
- An endpoint policy can restrict who may invoke which functions. Include both the function ARN and the version-qualified form (`:*`).

## The exam angle, and the traps

- *The function cannot reach the RDS database.* Attach it to the database's VPC with subnets and a security group that reach it, and give the role `AWSLambdaVPCAccessExecutionRole`.
- *After attaching to the VPC, calls to an external API fail.* NAT gateway in a public subnet, with the private subnets routed through it. Placing the function in a public subnet is wrong.
- *After attaching, calls to S3 or DynamoDB fail and no internet is wanted.* A gateway endpoint; an interface endpoint for Lambda is the wrong one.
- *S3, another account or an organization must invoke the function.* Resource-based policy, not the execution role.
- *The function must write to DynamoDB.* Execution role.
- *Invoke Lambda from inside a VPC with no internet.* Interface endpoint for Lambda.
- *Stop function code from calling EC2 APIs but let Lambda attach to the VPC.* `Deny` with `lambda:SourceFunctionArn`.
- *Trust policy.* It says who may assume the role (the Lambda service), not who may invoke the function.
- *`put-resource-policy` overwrites* statements added with `add-permission`.

## Recap

- Execution role: what the function may do; trust `lambda.amazonaws.com`. Resource-based policy: who may call the function. Explicit `Deny` wins everywhere.
- VPC attachment uses shared Hyperplane ENIs and needs `AWSLambdaVPCAccessExecutionRole`.
- A VPC function has no internet unless private subnets route to a NAT gateway in a public subnet; AWS services can also be reached through endpoints.
- The interface endpoint for Lambda is for calling Lambda privately.

## Sources

- [Defining permissions with an execution role](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html)
- [Resource-based IAM policies in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/access-control-resource-based.html)
- [Giving Lambda functions access to resources in a VPC](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc.html)
- [Internet access for VPC-connected functions](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-internet.html)
- [Connecting VPC interface endpoints for Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-endpoints.html)
- [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [How AWS enforcement code logic evaluates requests to allow or deny access](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html)
- [Working with Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html)
