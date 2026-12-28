## An identity with no password

An IAM **role** is an identity in your account with permission policies, much like an IAM user. The difference is how you use it. A user belongs to one person or workload and can hold long-term credentials: a password, or access keys. A role has neither. It is meant to be **assumed** by whoever needs it, and each time that happens AWS issues temporary security credentials for a **role session**. They expire on their own.

That one property explains why AWS steers applications toward roles:

- There is no secret to embed in code or copy to a server.
- A leaked credential stops working when it expires.
- Changing what the workload may do means editing the role, not redistributing keys.

A role can be assumed by an IAM user in the same or another account, by another role, by an AWS service, or by a user who signed in with an external identity provider through SAML 2.0 or OpenID Connect (federation has its own topic later). Whoever assumes it works with the role's permissions **instead of** their own, not in addition to them. When they stop using the role's credentials, their original permissions apply again.

IAM users still have a place where a role cannot be used, such as a third-party tool that only accepts access keys. Treat that as the exception.

## Two policies, two questions

A role is configured by two kinds of policy, and mixing them up is the most common mistake in this area.

| | Trust policy | Permissions policy |
| --- | --- | --- |
| Question | Who may assume this role? | What may the role session do? |
| Type | Resource-based, on the role | Identity-based, on the role |
| Has a `Principal` | Yes | No |

The **trust policy** is required. It is a resource-based policy whose resource is the role itself. The **permissions policy** lists actions and resources, like any identity-based policy; it has no `Principal` element because the principal is implicitly whoever holds it.

This trust policy lets the EC2 service assume a role:

```json
{
  "Version": "2012-10-17",
  "Statement": {
    "Effect": "Allow",
    "Principal": { "Service": "ec2.amazonaws.com" },
    "Action": "sts:AssumeRole"
  }
}
```

On its own it grants nothing inside your account. It only opens the door. What the instance can then do, say list one S3 bucket, comes from a permissions policy attached to the same role.

```bash
aws iam create-role --role-name report-reader \
  --assume-role-policy-document file://trust.json

aws iam put-role-policy --role-name report-reader \
  --policy-name read-reports \
  --policy-document file://permissions.json
```

Note the naming: the CLI and API call the trust policy the **assume role policy** (`--assume-role-policy-document`, `UpdateAssumeRolePolicy`). To change who can assume a role, you change that document. Editing the permissions policy never changes who may use the role.

## Who can be named as a principal

The `Principal` element accepts several kinds of identity, under different keys.

| Principal | Written as |
| --- | --- |
| Whole account | `"AWS": "111122223333"` or its `:root` ARN |
| One role | `"AWS": "arn:aws:iam::111122223333:role/app"` |
| One user | `"AWS": "arn:aws:iam::111122223333:user/ana"` |
| AWS service | `"Service": "lambda.amazonaws.com"` |
| Identity provider | `"Federated": "..."` |

Several facts about this element decide exam answers.

**The account form is not the root user.** `arn:aws:iam::111122223333:root` and the bare account ID mean the same thing: you delegate to the **account**. Its administrators then decide which of their users and roles may actually assume your role, by giving them permission to do so. Naming a specific role or user ARN is narrower.

**Groups cannot be principals.** A group is a way to hand out permissions, not an identity that authenticates. To let a team assume a role, name the account in the trust policy and grant the permission to the group on the other side.

**Wildcards are all or nothing.** You cannot use `*` to match part of an ARN, such as all roles starting with `app-`. A bare `"*"` means every principal, which on a trust policy is almost never what you want, because it lets others become a principal in your account. A service principal cannot be `*` either.

**Specific ARNs are stored as unique IDs.** When the trust policy names a particular role or user, IAM converts the ARN to that principal's unique ID on save. If someone deletes the role and creates another with the same name, the new one has a different ID and is **not** trusted. You must edit the policy and put the ARN back. This protects against someone recreating a deleted principal to inherit its access. If you need trust to survive recreation, name the account in `Principal` and restrict it with a condition on `aws:PrincipalArn`, because ARNs in conditions are not converted. The price is the protection just described: whoever can recreate a role with that name regains the trust.

To find roles that principals outside your account or organization can assume, use **IAM Access Analyzer**.

## Conditions narrow the trust

A trust policy can carry a `Condition`, and **all** conditions must be met for the role to be assumed. Conditions can require an external ID agreed with a third party, restrict the request to certain IP addresses or a date range, require that the caller supplies a source identity, or require multi-factor authentication. So a principal that is listed correctly can still be refused.

The same applies from the caller's side. If a user has a permissions boundary, it must allow `sts:AssumeRole`, or being listed in the trust policy does not help. How boundaries and explicit denies combine belongs to the IAM policies topic.

## Roles for AWS services

A **service role** is a role that an AWS service assumes to act on your behalf. Its trust policy names the service's principal. The identifier is defined by each service and usually looks like `service-name.amazonaws.com`. The Lambda execution role, covered in the Lambda functions topic, is a service role trusting `lambda.amazonaws.com`.

A **service-linked role** is a special kind of service role that the service itself predefines and owns. You can view it, and an administrator cannot edit its permissions or trust policy. It can only be removed through the linked service, typically after you delete the resources that depend on it. Some services create one automatically the first time you use a feature.

One consequence for your own roles: each compute service gets credentials only for a role that **trusts that service**. A role written for Lambda cannot simply be reused on EC2 until its trust policy also names `ec2.amazonaws.com`. You can list several services in one `Service` array:

```json
"Principal": {
  "Service": ["ecs.amazonaws.com", "elasticloadbalancing.amazonaws.com"]
}
```

## Roles or resource-based policies

Roles are the main way to grant access across accounts, but not the only one. Some services, such as S3, SNS and SQS, let you attach a policy straight to the resource and name the outside principal there. A role works as a proxy for resources that offer no such policy, and it collects access to many services in one place. The next lesson compares what the caller experiences in each case.

## How the exam asks

Stems usually describe a role that exists and has the right permissions, yet something cannot use it, or describe an application holding access keys and ask for the more secure design.

- **A service or principal cannot assume the role.** Check the trust policy. Adding actions to the permissions policy changes nothing.
- **"Store the access keys in an environment variable, encrypted."** Still a long-term credential. When the code runs on AWS compute, the expected answer is a role.
- **A group in the trust policy.** Not possible. Name the account or specific users and roles.
- **`:root` read as "only the root user".** It means the account.
- **A trusted role was deleted and recreated, and access broke.** The trust policy holds the old unique ID. Save the ARN again.
- **`Principal` in an identity-based policy.** Not allowed; it belongs in resource-based policies, of which the trust policy is one.
- **Editing a service-linked role.** You cannot change what it trusts or may do.

## Recap

- A role has no long-term credentials; assuming it yields temporary ones.
- The trust policy says who may assume; the permissions policy says what the session may do.
- Assumed permissions replace the caller's own.
- Principals can be accounts, users, roles, services or identity providers, never groups.
- Specific principal ARNs are tied to unique IDs.
- A service role trusts the service; a service-linked role is owned by it.

## Sources

- [IAM roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles.html)
- [AWS JSON policy elements: Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)
- [Create a role to delegate permissions to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-service.html)
- [Update a role trust policy](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_update-role-trust-policy.html)
- [Troubleshoot IAM roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_roles.html)
- [Cross account resource access in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies-cross-account-resource-access.html)
