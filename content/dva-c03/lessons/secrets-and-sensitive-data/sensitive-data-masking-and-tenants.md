## Data that is not a password

Personally identifiable information (PII) and protected health information (PHI) are sensitive too, and they flow through ordinary request handling. Two jobs follow: keep them out of places where too many people can read them, above all logs, and, in an application that serves many customers, make sure one tenant can never reach another's data.

## Masking data in CloudWatch Logs

A **data protection policy** tells CloudWatch Logs what sensitive data to look for in a log group and what to do about it. It finds matches with pattern matching and machine learning, using:

- **managed data identifiers**, ready-made types covering credentials (private keys, AWS secret access keys), financial data (card numbers), PII, PHI and device identifiers such as IP addresses;
- **custom data identifiers** that you define for formats of your own.

Some managed identifiers report a match only when certain **keywords** appear near the value, so a bare number in a terse log line may not be recognized the way the same number next to a descriptive label would be. After you create a policy, write a test event that looks like your real log lines and check that it comes back masked. Do not assume that selecting a data type covers every format your application produces.

A policy has exactly two statements: one **audits** and one **de-identifies** (masks). Logging is not interrupted by either. A sketch of the audit statement:

```json
{
  "Sid": "audit-policy",
  "DataIdentifier": ["arn:aws:dataprotection::aws:data-identifier/Address"],
  "Operation": { "Audit": { "FindingsDestination": {} } }
}
```

Matches are masked at every way out of the log group, including Logs Insights queries, metric filters and subscription filters. So a function subscribed to the group receives masked data too.

| Fact | Consequence |
| --- | --- |
| Detection happens at ingestion | Events ingested before the policy stay unmasked |
| `logs:Unmask` reveals the data | Grant it narrowly |
| Account-wide and log group policies both apply | Managed identifiers from either are masked |
| One policy per log group | Put all identifiers in it |

An account-wide policy also covers log groups created later. When matches are found, CloudWatch emits the `LogEventsWithFindings` metric in the `AWS/Logs` namespace, which you can alarm on.

A user with `logs:Unmask` can reveal values in the console, with the `unmask(@message)` command in Logs Insights, or with the `unmask` parameter of `GetLogEvents` and `FilterLogEvents`. Watch the managed policy `CloudWatchLogsFullAccess`: it includes `logs:Unmask`.

## Not logging it in the first place

Masking hides values from readers who lack a permission, and only for the data types you listed, from the time you listed them. Code that never writes the value is stronger. Log an **allow list** of fields, so that a field added later is left out until someone decides otherwise:

```python
import json
import logging

logger = logging.getLogger()
logger.setLevel(logging.INFO)

LOGGABLE = ("orderId", "tenantId", "status")

def lambda_handler(event, context):
    logger.info(json.dumps({name: event.get(name) for name in LOGGABLE}))
```

The opposite habit, logging the whole event and removing known sensitive fields, fails silently the day a new one appears. The same care applies to error messages, which often repeat the input. What to log and how to query it are covered in the logs topic.

## Keeping tenants apart

A multi-tenant application serves many customers from shared infrastructure. Isolation can be applied where code runs, where data is reached and where data is stored, and each layer solves a different problem.

### Where code runs: Lambda tenant isolation

Lambda normally reuses an execution environment for any later invocation of the same function. Whatever one request left in a global variable or in `/tmp` may still be there for the next, which may belong to another customer. A cache must therefore be keyed by tenant, and a global such as "the current tenant's settings" is a leak waiting to happen.

**Tenant isolation mode** removes the sharing: the caller sends a tenant ID, and an execution environment serves only that tenant. Its conditions:

- It can be enabled only when the function is **created**.
- Every invocation must carry the tenant ID, or it fails.
- Requests can arrive by synchronous or asynchronous invocation, or through API Gateway.
- It does not work with function URLs, provisioned concurrency, SnapStart or Lambda Managed Instances.
- Expect more cold starts, and a charge for each new tenant environment.

It does **not** separate permissions. All tenants use the same execution role, so the function can still read any tenant's data if its code asks for it.

### Where data is reached: session tags

To make IAM enforce the boundary, give each request credentials that only fit one tenant. The application assumes a role and passes the tenant as a **session tag**:

```bash
aws sts assume-role \
  --role-arn arn:aws:iam::111122223333:role/tenant-data \
  --role-session-name request-42 \
  --tags Key=tenant,Value=acme
```

Passing tags requires `sts:TagSession` in addition to `sts:AssumeRole`, and the role's **trust policy** must allow it, or assuming the role with tags fails. If this session then assumes another role, the tag is carried over only if it was marked **transitive**. In the session that carries the tag, `aws:PrincipalTag/tenant` is available to policies, so **one** role serves every tenant. For DynamoDB tables whose partition key is the tenant ID:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Query"],
    "Resource": "arn:aws:dynamodb:us-east-1:111122223333:table/Orders",
    "Condition": {
      "ForAllValues:StringEquals": {
        "dynamodb:LeadingKeys": ["${aws:PrincipalTag/tenant}"]
      },
      "Null": { "dynamodb:LeadingKeys": "false" }
    }
  }]
}
```

The `Null` test is needed because `ForAllValues` is true when a request has no key values. `Scan` is not granted: it reads across partitions. `LeadingKeys` is introduced in the DynamoDB topic, and policy variables in the IAM policies topic.

The policy enforces whatever tag the session was given, so it is only as trustworthy as the code that chose the value. A role's trust policy can restrict which tag values may be passed with `aws:RequestTag`. Assuming roles is covered in the roles and temporary credentials topic.

Compare a **key condition** that the code writes, or a check on the results. Those work while the code is correct; the policy still holds when it is not.

### Where data is stored: S3

| Pattern | Suits | Cost |
| --- | --- | --- |
| Shared bucket, one prefix per tenant | Many similar datasets | Bucket-level settings apply to all |
| One bucket per tenant | Different settings per tenant | Many buckets to manage |

Features such as default encryption and versioning are set on a bucket, not on a prefix. So if each tenant needs its own settings, use separate buckets; an account can have 10,000 by default, with increases on request. With shared buckets, the same tag variable scopes access, as in `arn:aws:s3:::amzn-s3-demo-bucket/${aws:PrincipalTag/tenant}/*`, with an `s3:prefix` condition for listing.

Caches are a shared layer too: an API Gateway cache key that omits the tenant can serve one customer's response to another, as the API Gateway topic explains.

## How the exam asks

- *Hide card numbers already being logged, without code changes.* A data protection policy on the log group. Old events remain unmasked.
- *Only auditors may see the real values.* `logs:Unmask` for them alone.
- *Alert when PII appears in logs.* An alarm on `LogEventsWithFindings`.
- *Never reuse an execution environment across customers.* Tenant isolation mode, on a new function.
- *Enforce per-tenant access to items with one role.* Session tags with `aws:PrincipalTag` and `dynamodb:LeadingKeys`.
- **Trap:** tenant isolation mode as data authorization. The execution role is the same for all tenants.
- **Trap:** expecting masking to remove data from before the policy, or to hide it from anyone with full CloudWatch Logs access.

## Recap

- Data protection policies audit and mask at ingestion; `logs:Unmask` reveals.
- Log an allow list of fields.
- Tenant isolation separates execution environments, not permissions.
- Session tags plus condition keys let IAM enforce tenant boundaries.
- Bucket-level settings decide between prefixes and separate buckets.

## Sources

- [Protect sensitive log data with masking](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data.html)
- [Understanding data protection policies](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/cloudwatch-logs-data-protection-policies.html)
- [View unmasked data](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data-viewunmasked.html)
- [Lambda tenant isolation](https://docs.aws.amazon.com/lambda/latest/dg/tenant-isolation.html)
- [Pass session tags in AWS STS](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html)
- [IAM policy elements: Variables and tags](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_variables.html)
- [Using IAM policy conditions for fine-grained access control](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/specifying-conditions.html)
- [Common general purpose bucket patterns](https://docs.aws.amazon.com/AmazonS3/latest/userguide/common-bucket-patterns.html)
