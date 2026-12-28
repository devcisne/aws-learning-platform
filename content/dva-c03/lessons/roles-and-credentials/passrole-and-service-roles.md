## Handing a role to a service

Many services ask you to choose a role when you configure them: the role a Lambda function runs as, or the role applications on an EC2 instance use. This is **passing** a role. You give the service the role's ARN, and the service assumes it later, whenever it needs to act.

That creates a risk. If any developer who can launch an instance could attach any role, a developer with little access could attach an administrator role, log in to the instance, collect its credentials and act as an administrator. So AWS checks a separate permission, **`iam:PassRole`**: may *this caller* hand *this role* to a service?

Three policies are involved, and each answers a different question.

| Policy | Attached to | Says |
| --- | --- | --- |
| Permissions policy | The service's role | What the workload may do |
| Trust policy | The service's role | The service may assume it |
| `iam:PassRole` grant | The person or pipeline | They may assign this role |

`PassRole` is a permission, **not an API operation**. You will never call it, and CloudTrail has no `PassRole` event. To audit which role was passed, read the event that created or changed the resource, such as Lambda's `CreateFunction`. Usually you pass the role once, at setup, not each time the service assumes it.

## Writing the grant

Limit which roles can be passed with `Resource`, and to which service with the `iam:PassedToService` condition key.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ec2:RunInstances",
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": "arn:aws:iam::111122223333:role/orders-app",
      "Condition": {
        "StringEquals": { "iam:PassedToService": "ec2.amazonaws.com" }
      }
    }
  ]
}
```

With this policy the user can launch instances and give them `orders-app`, and a launch naming any other role fails. A name prefix such as `role/orders-*` lets a team pass a family of roles. `iam:GetRole` is often granted alongside so the user can inspect the role being passed.

Points that matter:

- **The check is about the passer.** A correct trust policy on the role does not let an unauthorized user assign it.
- **The role's power is what you are delegating.** Do not let someone pass a role with more permissions than they should have, because whatever they build will use them.
- **Do not control passing with tags.** Using a `ResourceTag` condition on `iam:PassRole` does not give reliable results.
- **Same account only.** You cannot pass a role in account A to a service in account B. Create a role in B and pass that one.

The typical symptom of a missing grant is an `AccessDenied` saying the caller is not authorized to perform `iam:PassRole` on a role ARN, raised by an operation that has nothing obviously to do with IAM. A deployment pipeline that creates resources with roles needs this permission just as a person does. Some services also require it for a service-linked role that you specify explicitly.

## Instance profiles on EC2

EC2 needs one more object. A role is attached to an instance through an **instance profile**, a container that holds the role.

- A profile holds **at most one** role, though one role can be in several profiles.
- An instance has one role at a time, and every application on it shares that role's permissions.
- The console creates a profile with the same name as the role. With the CLI or API you create it and add the role yourself, then launch with the **profile** name.

```bash
aws iam create-instance-profile --instance-profile-name orders-app
aws iam add-role-to-instance-profile \
  --instance-profile-name orders-app --role-name orders-app
```

A role can be attached at launch or to an instance that is already running (`aws ec2 associate-iam-instance-profile`). Editing the role's policies affects every instance that uses it, with no redeployment. Swapping which role is inside a profile is different: the change has to propagate, and removing a role can take up to an hour to take effect. To change what an instance has, replace its instance profile. To force a changed profile to apply, disassociate and reassociate it, or stop and restart the instance.

The instance gets temporary credentials from the **instance metadata service**, and they are renewed before they expire. The AWS SDKs and CLI pick them up without any configuration, so no access keys go on the machine. If you read the metadata yourself and cache the result, you have to fetch a fresh set before the current one expires.

Containers can do better than sharing the host's role. With Amazon ECS you can give each **task** its own role, separate from the role of the instance underneath, which is the least-privilege choice when different workloads share a host.

## Reaching another account from a workload

A workload's own role can assume a role elsewhere. Nothing special is needed beyond the two grants from the previous lesson: the instance role in account A has permission for `sts:AssumeRole` on the role in B, and the role in B trusts the instance role's ARN.

```json
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::111111111111:role/orders-app" },
  "Action": "sts:AssumeRole"
}
```

The trust policy in B names the **role**, not `ec2.amazonaws.com`. The EC2 service principal belongs on the role in A, which EC2 assumes. In B the caller is that role. Because this is role chaining, the second session is limited to an hour.

## When a service calls your resource

The other direction has its own trap. Some services use their service principal to write into your resources: CloudTrail delivering logs to a bucket, for instance. A policy that allows `cloudtrail.amazonaws.com` and nothing more authorizes the **service**, not the customer who configured it. Someone in another account who knows your bucket name could point their trail at it. This is the cross-service form of the confused deputy.

Add a condition saying on whose behalf the service may act:

| Condition key | Restricts to |
| --- | --- |
| `aws:SourceArn` | One specific resource |
| `aws:SourceAccount` | Resources of one account |
| `aws:SourceOrgID` | Resources of one organization |

```json
"Condition": {
  "StringEquals": { "aws:SourceAccount": "111122223333" }
}
```

AWS recommends using these wherever a service principal is granted access, where the service supports them. Keep this apart from the **external ID**, which protects a role assumed by a third-party company's account, not by an AWS service.

## How the exam asks

- **A developer can create the resource type but the deployment fails once a role is specified.** Grant `iam:PassRole` for that role.
- **"Developers must not be able to give workloads more access."** Restrict the `Resource` of `iam:PassRole`; do not use `*`.
- **`sts:AssumeRole` offered as the fix.** It lets the developer use the role themselves. It does not let them assign it to a service.
- **Changing the trust policy.** It controls which service may assume, not which person may pass.
- **The application on EC2 needs AWS access.** A role in an instance profile, never access keys in a file or AMI.
- **A role created by CLI is not selectable at launch.** It was not put in an instance profile.
- **Passing a role across accounts.** Impossible; use a role in the target account.
- **A service principal can write to your bucket from anyone's account.** `aws:SourceArn` or `aws:SourceAccount`.

## Recap

- Passing a role requires `iam:PassRole` on the caller.
- Scope it by role ARN and `iam:PassedToService`.
- It is a permission, not an API call, and works only within one account.
- EC2 takes a role through an instance profile holding one role.
- Instance credentials are temporary and renewed automatically.
- Conditions on the source account or ARN protect resources that services write to.

## Sources

- [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)
- [Use an IAM role to grant permissions to applications running on Amazon EC2 instances](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_switch-role-ec2.html)
- [Use instance profiles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_switch-role-ec2_instance-profiles.html)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html)
- [Troubleshoot IAM roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_roles.html)
- [Methods to assume a role](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_manage-assume.html)
