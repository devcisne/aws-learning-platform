## A request and the policies that answer it

Every call to AWS, from the console, the CLI or an SDK, is a request that AWS authenticates and then authorizes. To authorize it, AWS gathers a **request context** and compares it with the policies that apply. IAM describes that context with four parts, known as PARC:

| Part | Question | Example |
| --- | --- | --- |
| Principal | Who is asking? | A role session, an IAM user |
| Action | What operation? | `s3:GetObject` |
| Resource | On which object? | An object ARN |
| Condition | Under what circumstances? | Source address, time, tags, MFA |

A **policy** is a JSON document that states which of these combinations are allowed or denied. The same permission works however you call the API: if a user may call `GetUser`, they may do it from the console, the CLI or code.

Two facts drive everything else. A request is **denied by default** (the account root user is the exception, with full access), and it succeeds only when some policy allows it and nothing blocks it.

## Identity-based and resource-based policies

The two policy types that **grant** permissions most often differ in where they are attached.

An **identity-based policy** is attached to an IAM user, group or role and says what that identity can do. It has no `Principal` element, because the principal is whoever it is attached to.

A **resource-based policy** is attached to a resource, such as an S3 bucket, an SQS queue, a KMS key or a DynamoDB table, and says who can do what to it. It must name a `Principal`. Only some services support these.

| | Identity-based | Resource-based |
| --- | --- | --- |
| Attached to | User, group, role | The resource |
| `Principal` | Not allowed | Required |
| Can be managed | Yes | No, inline only |

This identity-based policy lets its holder list, read and write under `marketing/` only. It does not allow a list request without that prefix:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::amzn-s3-demo-bucket",
      "Condition": { "StringLike": { "s3:prefix": "marketing/*" } }
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/marketing/*"
    }
  ]
}
```

Notice the two ARNs. Listing is an action on the **bucket**, while reading and writing act on **objects**, whose ARNs continue after the bucket name. A policy that gives `s3:GetObject` on the bucket ARN alone does not cover the objects.

A resource-based policy for the same bucket names the caller instead:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:role/report-reader" },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*"
    }
  ]
}
```

An IAM role is a special case: it is both an identity and a resource. It carries identity-based permissions policies (what the role can do) and a resource-based **trust policy** (who can assume it). Assuming roles and temporary credentials come in their own topic. For Lambda's execution role and function policy, see the Lambda functions topic.

## Naming principals

A `Principal` can be an account, an IAM user, an IAM role, a role session, a federated principal, an AWS service (written like `s3.amazonaws.com`) or everyone.

- **An account** (`"123456789012"` or `arn:aws:iam::123456789012:root`) delegates to the whole account. Despite the word `root`, it does not limit the grant to the root user. The administrator of that account decides which identities get to use it.
- **`"*"`** with `Allow` means everyone, including anonymous users. Use it only when you intend public access.
- **A group cannot be a principal.** Groups organize permissions; they never authenticate.
- **No partial wildcards.** You cannot write `role/app-*` in `Principal`. To match a pattern, use a condition on `aws:PrincipalArn`.

A related trap concerns trust policies. When you save one that names a specific role or user ARN, AWS stores that identity's unique ID. If you delete the identity and recreate it with the same name, the policy no longer applies until you edit it.

## Action, Resource and their wildcards

Actions are written `service:Name` and are not case sensitive. `*` matches any run of characters and `?` matches one, so `s3:*` is every S3 action and `iam:*AccessKey*` is every access key operation.

In a `Resource` ARN the wildcard can span `/`. The pattern `arn:aws:s3:::amzn-s3-demo-bucket/*/test/*` matches `1/test/a.jpg` and also `1/2/3/test/a.jpg`, so a "one folder deep" assumption grants more than you meant. Some actions do not support individual resources and need `"Resource": "*"`.

`NotAction` matches everything **except** the listed actions. The effect changes its meaning:

- `Allow` with `NotAction: "iam:*"` and `Resource: "*"` grants every action in every service except IAM. It easily grants far more than intended.
- `Deny` with `NotAction: "iam:*"` denies everything except IAM. It grants nothing, not even IAM; that still needs an `Allow`.

## Managed and inline policies

Identity-based policies come in three forms.

- **AWS managed** policies are written and updated by AWS. You cannot edit them, and an update affects every identity they are attached to. They are quick to start with and usually broader than one workload needs.
- **Customer managed** policies are yours, have their own ARN, can be attached to many identities, and a change reaches all of them.
- **Inline** policies are embedded in one user, group or role, with a strict one-to-one relationship, and are deleted with it.

Choose a managed policy when more than one identity could use the permissions.

## Other policy types

Several policy types only **limit** what the two above grant: permissions boundaries, session policies, and AWS Organizations service control policies (SCPs) and resource control policies (RCPs). VPC endpoint policies add a boundary for traffic through an endpoint. How they combine is the subject of the next lesson.

## How the exam asks

Expect a short scenario and a question about **which policy goes where**.

- *Let another account or an AWS service reach a resource.* A resource-based policy on the resource (or a role it can assume). An identity policy in your own account cannot name outsiders, because it has no `Principal`. For another account, its identity also needs an identity-based allow.
- *One set of permissions for many users or roles, changed in one place.* A customer managed policy, not copies of an inline policy.
- *Grant to a group in a bucket policy.* Not possible. Attach an identity-based policy to the group.
- *Listing works but downloading fails, or the reverse.* Check the bucket ARN against the object ARN.
- *"Allow everything except IAM".* Recognize `NotAction`, and remember that with `Allow` it grants everything you did not list, so it is broad.
- *A role or user named in a trust policy was deleted and recreated, and can no longer assume the target role.* Edit the **target** role's trust policy to name it again.

## Recap

- Requests are denied unless a policy allows them.
- Identity-based: attached to an identity, no `Principal`. Resource-based: attached to a resource, names a `Principal`, always inline.
- Bucket actions and object actions need different ARNs.
- Managed policies are reusable; inline policies live and die with one identity.
- Groups are never principals.

## Sources

- [Policies and permissions in AWS Identity and Access Management](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html)
- [Identity-based policies and resource-based policies](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_identity-vs-resource.html)
- [Managed policies and inline policies](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_managed-vs-inline.html)
- [Processing the request context](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-reqcontext.html)
- [AWS JSON policy elements: Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)
- [IAM JSON policy elements: Action](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_action.html)
- [IAM JSON policy elements: NotAction](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notaction.html)
- [IAM JSON policy elements: Resource](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_resource.html)
- [IAM policy elements: Variables and tags](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_variables.html)
