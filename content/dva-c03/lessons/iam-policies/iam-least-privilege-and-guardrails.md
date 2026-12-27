## What least privilege means

Grant **only the permissions a task needs**: specific actions, on specific resources, under specific conditions. It is safer to start small and add than to start broad and hope to trim later, because unused permissions are exactly what an attacker or a bug can exploit.

For a workload, that means a role (with temporary credentials, not an IAM user's keys) whose policy looks like the code. A function that reads one table should name the read actions and that table's ARN, not `dynamodb:*` on `*`. Three habits follow:

- **Actions:** list the ones the code calls. Wildcards also pick up actions you did not think about.
- **Resources:** name ARNs wherever the action supports them.
- **Conditions:** add tags, source, transport or calling service where they shrink access further.

IAM classifies each action by **access level**: `List`, `Read`, `Write`, `Permissions management` or `Tagging`. The policy summary in the console shows the levels a policy grants, which is a quick way to notice that a "read-only" policy can also write or change permissions.

## Getting there in practice

Least privilege is not a one-time task. Review and remove unused users, roles, permissions, policies and credentials regularly, and verify that any public or cross-account access is still required.

AWS managed policies are a reasonable start, but they serve every customer, so they are rarely least privilege for your case. The recommended path is to begin with them, watch what is used, then replace them with a narrower customer managed policy and test it before production.

Two tools show what is used.

**Last accessed information** (the Access Advisor tab) shows when a user, group, role or policy last tried to reach each allowed service, and for many services, which management actions. It helps you **remove** what is unused. To watch for unused permissions continuously, use IAM Access Analyzer's **unused access analyzers**. Know the limits of last accessed information:

- It reports **attempts**, including denied ones. CloudTrail is the authority on what succeeded.
- Action detail covers management actions only, not data events.
- It reflects identity policies only, not resource policies, boundaries, SCPs or session policies.
- `iam:PassRole` is not tracked.

**IAM Access Analyzer policy generation** reads a user's or role's **CloudTrail** history for a period you choose (up to 90 days) and writes a **policy template** from it. You need a CloudTrail trail. It is a draft to review:

- Some services get action-level detail; others only the service, and you add the actions.
- Data events, such as S3 object-level activity, are not identified at action level.
- The template has placeholder resource ARNs for you to replace with your own.
- `iam:PassRole` is not included.
- Denied events are also reviewed, so check that nothing unwanted slipped in.

Access Analyzer does two other jobs that are easy to confuse with generation:

| Feature | Answers |
| --- | --- |
| Policy generation | What did this identity actually use? |
| Policy validation | Is this policy well formed, and is it overly permissive? |
| External and public access findings | Who outside can reach my resources? |

## Permissions boundaries for delegation

Sometimes developers must create identities themselves, typically roles for their workloads. Letting them create identities and attach policies freely lets them create something more powerful than they are. A **permissions boundary** solves this: you allow the creation **only if** the new identity carries a given boundary. The example delegates **users** under the `/app/` path; for workload roles, apply the same pattern with the role versions of these actions.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CreateOnlyWithBoundary",
      "Effect": "Allow",
      "Action": [
        "iam:CreateUser",
        "iam:AttachUserPolicy",
        "iam:PutUserPolicy",
        "iam:PutUserPermissionsBoundary"
      ],
      "Resource": "arn:aws:iam::123456789012:user/app/*",
      "Condition": {
        "StringEquals": {
          "iam:PermissionsBoundary": "arn:aws:iam::123456789012:policy/team-boundary"
        }
      }
    },
    {
      "Sid": "ProtectBoundaryPolicy",
      "Effect": "Deny",
      "Action": [
        "iam:CreatePolicyVersion",
        "iam:DeletePolicy",
        "iam:DeletePolicyVersion",
        "iam:SetDefaultPolicyVersion"
      ],
      "Resource": "arn:aws:iam::123456789012:policy/team-boundary"
    },
    {
      "Sid": "KeepBoundaries",
      "Effect": "Deny",
      "Action": "iam:DeleteUserPermissionsBoundary",
      "Resource": "*"
    }
  ]
}
```

All three statements are needed. The path in the first `Resource` matters: these actions also work on existing users, so with `*` the delegate could put `team-boundary` on an administrator, or swap their own boundary for it. Keep the delegate outside `/app/`. The condition forces the boundary onto new users. The first deny stops the delegate from rewriting the boundary, and the second stops them from removing it. If the delegate's own identity is also limited by a boundary, protect that policy from edits too.

A boundary on the delegate limits **only the delegate**. It does not pass down: a delegate who may not use S3 can still create a user who can, unless the condition forces a boundary **that itself excludes S3**. A boundary also grants nothing, so the delegate still needs identity policies like the one above.

## SCPs in brief

In an AWS Organizations setup, **service control policies** are guardrails over whole accounts or OUs. They set the maximum for every user and role in the member accounts, including the root user but not service-linked roles, and grant nothing. Choose one when the rule must hold across accounts and local administrators must not be able to lift it. Choose a boundary when the rule applies to particular users or roles inside one account.

## Passing a role to a service

Configuring many services means handing them a role to use later, for example when you create a Lambda function with an execution role. The person or pipeline doing that needs **`iam:PassRole`** on that role. Without this control, someone with few permissions could attach a powerful role to a service and act through it.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": "arn:aws:iam::111122223333:role/app-lambda-*",
      "Condition": {
        "StringEquals": { "iam:PassedToService": "lambda.amazonaws.com" }
      }
    }
  ]
}
```

- Scope `Resource` to the approved roles; `*` lets the user pass any of them.
- `iam:PassedToService` limits which service receives the role.
- `PassRole` is a **permission, not an API call**, so CloudTrail has no `PassRole` event. Look at the call that created or changed the resource.
- A role can only be passed to a service in the same account.
- Do not try to control passing with `ResourceTag` conditions; the result is not reliable.

`iam:PassRole` differs from `sts:AssumeRole`: passing gives a role to a service, assuming lets **you** become it. The role's trust policy must still allow the service.

## How the exam asks

- *Reduce a broad policy to what the application used, with the least effort.* Access Analyzer policy generation from CloudTrail.
- *Find permissions that have not been used.* Last accessed information.
- *Check a policy for errors or risky grants before deploying.* Policy validation.
- *Developers create roles or users without exceeding a limit.* Boundary required by a condition, plus protection of the boundary.
- *Block a service or Region across many accounts.* An SCP.
- *Deployment fails with a `PassRole` error.* Grant `iam:PassRole` on that specific role to the deployer, not to the function's role.
- **Trap:** attaching a boundary or SCP and expecting access to appear.
- **Trap:** treating a generated policy as final. It misses data events and `PassRole`.

## Recap

- Specific actions, resources and conditions; start narrow and widen when needed.
- Last accessed finds the unused; policy generation drafts from CloudTrail; validation checks the text.
- Delegate with a required, protected boundary.
- SCPs guard accounts; boundaries guard identities.
- `iam:PassRole`, scoped to specific roles, controls what services can be given.

## Sources

- [Security best practices in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)
- [Prepare for least-privilege permissions](https://docs.aws.amazon.com/IAM/latest/UserGuide/getting-started-reduce-permissions.html)
- [Refine permissions in AWS using last accessed information](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_last-accessed.html)
- [IAM Access Analyzer policy generation](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-generation.html)
- [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)
- [Policies and permissions in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html)
- [Processing the request context](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-reqcontext.html)
- [Grant a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)
