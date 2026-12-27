## When a statement applies

A `Condition` block narrows a statement. The statement, whether `Allow` or `Deny`, takes effect only when the condition is true. It compares a **context key** from the request with values in the policy, using a **condition operator**:

```json
"Condition": { "StringEquals": { "aws:PrincipalTag/team": "payments" } }
```

Keys that start with `aws:` are global and work across services. Others belong to one service, such as `s3:prefix`. Key names are not case sensitive; whether values are depends on the operator (`StringEquals` is, `StringEqualsIgnoreCase` is not).

| Operator family | Examples | Used for |
| --- | --- | --- |
| String | `StringEquals`, `StringLike` | Tags, names, Regions |
| Numeric, date | `NumericLessThan`, `DateGreaterThan` | Ages, limits, times |
| Boolean | `Bool` | TLS, MFA |
| IP address | `IpAddress`, `NotIpAddress` | CIDR ranges |
| ARN | `ArnLike`, `ArnNotLike` | Resource and principal ARNs |

Only `StringLike` and `StringNotLike` among the string operators treat `*` and `?` as wildcards. The ARN operators all accept them: despite its name, `ArnEquals` behaves exactly like `ArnLike`.

## How several conditions combine

- Several **operators** in one block: **AND**.
- Several **keys** under one operator: **AND**.
- Several **values** for one key: **OR**.
- Several values under a **negated** operator (`StringNotEquals`): **NOR**, true only if none match.

```json
"Condition": {
  "StringEquals": { "aws:PrincipalTag/department": ["finance", "legal"] },
  "IpAddress": { "aws:SourceIp": "203.0.113.0/24" }
}
```

This requires (finance **or** legal) **and** the address range. To express "either of two different keys", write two statements, since statements are combined with OR.

## Keys that are not there

This is where most mistakes happen. Many keys exist only in some requests. A tag key is present only if the tag exists; MFA keys only with temporary credentials.

- With an ordinary operator, a **missing key makes the condition false**. The statement does not apply.
- With a **negated** operator such as `StringNotEquals` or `ArnNotLike`, a missing key makes it **true**.
- Adding **`IfExists`** to an operator says "check the value if the key is there, and otherwise treat this as true".
- The **`Null`** operator tests presence itself: `"true"` means the key is absent, `"false"` means it exists. For example, `aws:TokenIssueTime` exists only for temporary credentials.

Which outcome is safe depends on the effect. In an `Allow`, a missing key that evaluates to false grants nothing, which is safe. But an `Allow` with a negated or `IfExists` operator evaluates to **true** when the key is missing, and so grants. In a `Deny`, a false means **nothing is denied**.

## Requiring MFA

`aws:MultiFactorAuthPresent` is included only with temporary credentials. Requests signed with an IAM user's long-term access keys do not carry it at all. So this statement has a hole:

```json
{
  "Effect": "Deny",
  "Action": "s3:DeleteObject",
  "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*",
  "Condition": { "Bool": { "aws:MultiFactorAuthPresent": "false" } }
}
```

A CLI call with access keys has no key, the condition is false, and the delete is not denied. Use `BoolIfExists` instead:

```json
"Condition": { "BoolIfExists": { "aws:MultiFactorAuthPresent": "false" } }
```

Now the deny applies both to sessions without MFA and to requests that carry no MFA key. It can break scripts that rely on access keys, which is the price of the rule. Obtaining MFA-backed temporary credentials comes in the roles and temporary credentials topic.

For freshness, `aws:MultiFactorAuthAge` holds the seconds since MFA, so `"NumericLessThanEquals": {"aws:MultiFactorAuthAge": "3600"}` in an `Allow` demands MFA within the last hour. These keys are also absent for federated identities.

## Network and transport keys

`aws:SecureTransport` says whether the request used TLS. To enforce HTTPS on a bucket:

```json
{
  "Effect": "Deny",
  "Principal": "*",
  "Action": "s3:*",
  "Resource": [
    "arn:aws:s3:::amzn-s3-demo-bucket",
    "arn:aws:s3:::amzn-s3-demo-bucket/*"
  ],
  "Condition": { "Bool": { "aws:SecureTransport": "false" } }
}
```

`aws:SourceIp` matches **public** address ranges. It is **not present** when the request goes through a VPC endpoint, so an IP allow list stops matching there. Use `aws:SourceVpc` or `aws:SourceVpce` for endpoint traffic. To restrict private addresses too, add `aws:VpcSourceIp` **together with** one of them, because unrelated VPCs can use the same address ranges.

Be careful with a `Deny` on these network keys. When AWS services call other services for you, some network information is removed, so the deny can block them. AWS suggests excluding service principals with `aws:PrincipalIsAWSService` set to `false`. For the VPC keys, requests a service makes with your own permissions also need an exception, using `aws:ViaAWSService`.

Other useful global keys:

| Key | What it restricts |
| --- | --- |
| `aws:RequestedRegion` | Which Region's endpoint is called |
| `aws:PrincipalOrgID` | Callers to one organization |
| `aws:PrincipalArn` | The caller (a role's ARN, not the session's) |
| `aws:SourceArn`, `aws:SourceAccount` | Which resource an AWS service is acting for |

Watch `aws:RequestedRegion` with global services: IAM calls always go to `us-east-1`, so denying every other Region also blocks IAM unless you exempt it.

The last pair belongs in resource policies that trust a service principal; the Lambda topics use them for S3 invocations.

## Tags and policy variables

Tag conditions let one policy serve many identities (attribute-based access control):

- `aws:PrincipalTag/key`: a tag on the caller.
- `aws:ResourceTag/key`: a tag on the resource, where the service supports it.
- `aws:RequestTag/key` and `aws:TagKeys`: tags being passed **in this request**, for controlling tagging.

A **policy variable** such as `${aws:username}` or `${aws:PrincipalTag/team}` is replaced with the request's value at evaluation time:

```json
{
  "Effect": "Allow",
  "Action": ["s3:GetObject", "s3:PutObject"],
  "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/${aws:PrincipalTag/team}/*"
}
```

Variables need `"Version": "2012-10-17"` in the policy; otherwise they are read as literal text. They work in the resource part of an ARN and in string and ARN conditions, not in numeric or date ones. A `Resource` whose variable has no value matches nothing. `aws:username` exists for IAM users but **not** for role sessions.

Comparing a caller tag with a resource tag works the same way, by putting a variable on the value side:

```json
"Condition": {
  "StringEquals": { "aws:ResourceTag/project": "${aws:PrincipalTag/project}" }
}
```

In an `Allow`, this grants access only where the two tags match, so a new project needs tags, not a new policy. If either tag is missing, the statement does not apply. In a `Deny` written with `StringNotEquals`, a missing tag counts as not equal, so untagged callers are refused too.

## Testing whether a condition will match

Read a condition against one concrete request, key by key. Take the earlier block requiring a department of `finance` or `legal` and a source address in `203.0.113.0/24`:

| Request | Result |
| --- | --- |
| `legal`, address inside the range | Match |
| `legal`, address outside | No match: the second key fails |
| No department tag, inside | No match: a missing key is false |
| `finance`, through a VPC endpoint | No match: there is no `aws:SourceIp` |

"No match" means only that this statement does not apply. Another statement may still allow or deny the request.

## Keys with several values

Some keys hold a list, such as `aws:TagKeys` or `dynamodb:Attributes`. Qualify the operator with `ForAllValues:` (every value in the request must match the policy) or `ForAnyValue:` (at least one must).

`ForAllValues` is also **true when the request has no values**. In an `Allow`, pair it with `Null` set to `"false"` so an empty request does not pass.

## How the exam asks

- *Require MFA, including for CLI users.* `Deny` with `BoolIfExists` and `false`. Plain `Bool` misses access keys, and `Allow` with `BoolIfExists` and `true` lets access keys through.
- *Only over HTTPS.* `Deny` when `aws:SecureTransport` is `false`.
- *An IP restriction stopped working after adding a VPC endpoint.* `aws:SourceIp` is absent there.
- *Each user or team gets its own folder or table, with one policy.* A policy variable, not one policy per person.
- *Restrict who may invoke or write from a service trigger.* `aws:SourceArn`, not `aws:PrincipalArn`.
- **Trap:** reading two keys in one block as "either". It means both.

## Recap

- Operators and keys are ANDed; values are ORed; negated values are NOR.
- A missing key is false for positive operators and true for negated ones; `IfExists` and `Null` control this.
- MFA denial needs `BoolIfExists`.
- Variables and tag keys scale one policy across identities.

## Sources

- [IAM JSON policy elements: Condition](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition.html)
- [IAM JSON policy elements: Condition operators](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_condition_operators.html)
- [Conditions with multiple context keys or values](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-logic-multiple-context-keys-or-values.html)
- [IAM policy elements: Variables and tags](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_variables.html)
- [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html)
