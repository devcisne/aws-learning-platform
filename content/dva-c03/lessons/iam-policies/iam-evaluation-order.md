## Three rules that settle most cases

1. **Implicit deny.** Everything is denied to start with (the account root user is the exception).
2. **Explicit allow.** Some applicable policy must say `Allow`.
3. **Explicit deny wins.** One matching `Deny`, in any policy type, ends the evaluation, whatever else allows it.

An **implicit** deny is the absence of an allow, so adding an allow fixes it. An **explicit** deny is a `Deny` statement, and no number of allows overrides it: you have to change or remove that statement, or stop matching its conditions.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["iam:Get*", "iam:List*"], "Resource": "*" },
    { "Effect": "Deny", "Action": "iam:*Report", "Resource": "*" }
  ]
}
```

Here `iam:CreatePolicy` is implicitly denied, and a second policy could grant it. A report action such as `iam:GetOrganizationsAccessReport` matches both statements and is explicitly denied, so no second policy can grant it.

## The order AWS follows

For a request within one account, AWS first looks through **every** applicable policy for a matching `Deny`. If there is none, it walks the policy types:

| Step | Policy type | What happens without an allow |
| --- | --- | --- |
| 1 | RCPs, then SCPs (if any) | Denied |
| 2 | Resource-based policy | May allow on its own |
| 3 | Identity-based policies | Denied |
| 4 | Permissions boundary (if set) | Denied |
| 5 | Session policy (if passed) | Denied |

The "denied" outcomes in steps 3 to 5 apply when the resource-based policy did not already settle the request, which is explained below.

The types play two different roles. Identity-based and resource-based policies **grant**. RCPs, SCPs, permissions boundaries and session policies only **limit**: an allow in one of them never gives access by itself.

## Combining identity and resource policies

In the same account the two grant types add up: **the union**. If either allows the action and neither denies it, the request succeeds, provided no limit (below) lacks the allow. A bucket policy that names your user is enough even when your identity policies say nothing about the bucket.

Two exceptions matter. A **role trust policy** and a **KMS key policy** must themselves allow the access; an identity policy alone is not enough. Other services may have similar rules, so check the service's documentation.

## Combining with limits

An identity-based grant and a limit combine as an **intersection**: the action must be allowed by both. Some same-account resource-based grants get past boundaries and session policies, as the next section shows.

- **Permissions boundary.** A managed policy set on a user or role as its maximum. Effective identity permissions are what both the identity policies and the boundary allow. A boundary of `s3:*` with an identity policy of `iam:CreateUser` yields nothing: S3 is permitted but never granted, and user creation is granted but not permitted.
- **SCPs.** Set in AWS Organizations on the organization root, an OU or an account. They cap what users and roles in member accounts can do, including each member account's root user. They grant nothing. They do not restrict the management account or service-linked roles.
- **RCPs.** The same idea from the other side: they cap what can be done to **resources** in member accounts, even by outside principals.
- **Session policies.** Optionally passed when assuming a role or creating a federated user session; the identity's permissions are cut to the overlap with them.

In an organization with no resource-based policy involved, a user needs the action allowed by the identity policy, the SCPs and the RCPs, all at once. Add a boundary and it must allow the action too.

## Who the resource policy names

Within one account, whether a resource-based allow gets past a missing allow in a boundary or session policy depends on **which principal it names**.

| `Principal` in the resource policy | Limited by a missing allow in a boundary or session policy? |
| --- | --- |
| IAM user ARN | No |
| Role session ARN | No |
| IAM role ARN | Yes |

A role never makes requests as itself: the caller is a **role session**. Naming the session ARN grants to that session directly. Naming the role ARN grants to the role, so the role's own limits still apply.

A bucket policy that allows everyone (`"Principal": "*"`) is likewise not limited by a session policy.

So, if a bucket policy allows `role/uploader` and the role's boundary does not allow S3, the upload fails. If the same bucket policy names an IAM user whose boundary does not allow S3, it succeeds. An explicit `Deny` in the boundary blocks all three cases.

## Cross-account requests

When the principal is in account A and the resource in account B, AWS evaluates **both accounts**, and both must allow:

- an **identity-based policy** in A allowing the action on B's resource, and
- a **resource-based policy** in B naming A, or a specific identity in A.

This is not the union rule. Either half alone is refused. Account A's boundaries and SCPs limit its side; a `Deny` on either side wins. Account B can delegate no more than it grants: if B's policy lets account A only list, an administrator in A who writes `s3:*` still gives their users only listing.

The alternative is a role in B that A's principals assume. With a resource-based policy the caller **keeps their own permissions** while reaching B, which suits copying from a bucket in A to one in B. On assuming a role, the caller gives up their original permissions and takes the role's. Services without resource-based policies need the role. Both approaches work only within one AWS partition.

## Reading an access denied message

Many services say which kind of policy refused:

- `with an explicit deny in a ... policy`: find that `Deny` statement.
- `because no ... policy allows the ... action`: add the missing allow in that type.

The named type might be an identity-based policy, a boundary, an SCP, a session policy, a resource-based policy, a role trust policy, a VPC endpoint policy or, for an explicit deny, a resource control policy. If several types deny, the message names only one, so fixing it may reveal the next. Not every service uses this format.

## How the exam asks

The usual stem: "an identity policy allows the action, but the request fails. Why?" Look for a matching `Deny`, then for a limit that lacks the allow (boundary, SCP, session policy), then for a missing second half in a cross-account call.

- **Trap: a more specific allow beats a deny.** It never does.
- **Trap: an SCP or boundary grants access.** It only caps it.
- **Trap: cross-account works with just a bucket policy.** The caller also needs an identity policy.
- **Trap: same-account access always needs both.** One allow is enough for most resources; trust policies and key policies are the exceptions.
- **Trap: an SCP does not touch the root user.** It does, in member accounts.
- **Trap: unused permissions in another group block you.** A policy that does not mention an action denies nothing explicitly; grants from all attached and group policies add up.

A related one: a resource policy that uses `Deny` with `NotPrincipal` always denies principals that have a boundary. AWS recommends `Deny` with `ArnNotEquals` on `aws:PrincipalArn` instead.

## Recap

- Explicit deny, then allow needed, otherwise implicit deny.
- Same account: identity and resource policies add up.
- Boundaries, SCPs, RCPs and session policies intersect and never grant.
- Cross-account: both accounts must allow.
- Naming a role ARN and naming a session ARN behave differently under limits.

## Sources

- [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [How AWS enforcement code logic evaluates requests to allow or deny access](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html)
- [The difference between explicit and implicit denies](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_AccessPolicyLanguage_Interplay.html)
- [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html)
- [Cross account resource access in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies-cross-account-resource-access.html)
- [Permissions boundaries for IAM entities](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)
- [Policies and permissions in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html)
- [Processing the request context](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-reqcontext.html)
- [Access denied error messages](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_access-denied.html)
