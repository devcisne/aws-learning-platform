## Who can see your prompts

A prompt often carries the most sensitive data an application has: a customer's message, a medical note, a contract. The first question about any AI service is who else gets to read it.

For Bedrock, the answer starts with where the model runs. In each Region, Amazon Bedrock runs each provider's models in a **model deployment account** that the Bedrock service team owns and operates. It copies the provider's inference software into that account, and the provider has no access to it. So model providers cannot read your prompts, the completions or Bedrock's logs. AWS also states that Bedrock does not share your content with model providers under any data retention mode.

One exception to watch: if you use a Bedrock gateway that routes a request to a third-party endpoint, including a failover route, the prompt leaves AWS and that provider's terms apply.

The shared responsibility model still applies. AWS protects the infrastructure; you control your content, your access rules and your configuration.

## Encryption and careless places

Traffic to the Bedrock API uses TLS; AWS requires TLS 1.2 and recommends 1.3. At rest, you can choose your own AWS KMS keys for resources that hold your data, including:

- model customization jobs and the custom models they produce;
- agents, and knowledge base data source ingestion jobs;
- model evaluation jobs;
- guardrails, which use an AWS managed key unless you choose a customer managed one.

Data you keep in Amazon S3, such as training data or knowledge base sources, is encrypted with S3's options, including SSE-KMS. Amazon Macie can help find sensitive data in those buckets. KMS itself comes in the encryption topic.

Tags and free-form name fields are not protected places. Their contents can appear in billing or diagnostic logs, so never put customer data or secrets in them.

## Data retention

Separately from your own logs, Bedrock may store inputs and outputs, mainly for abuse detection. You control the most that is allowed with a **data retention mode**:

| Mode | Meaning |
| --- | --- |
| `none` | Zero data retention |
| `default` | The model's own retention policy applies |
| `aws_review` | AWS may retain content and review it, automatically or by people |
| `inherit` | No opinion here; use the next broader scope |

A legacy mode, `provider_data_share`, still works for accounts that set it, but it shares nothing with providers.

Three behaviors are worth understanding.

**Scopes.** A mode is set per Region, on the account or on a project, and the `bedrock-runtime` and `bedrock-mantle` endpoints keep separate settings. The effective mode is the first value that is not `inherit`, looking at the project, then the account, then the model's default.

**Some models require retention.** The modes are ordered from least to most permissive: `none`, `default`, `aws_review`, then the legacy `provider_data_share`. If your effective mode is lower than the model requires, the model is unavailable; on `bedrock-runtime` the request fails with a `ValidationException`. Choosing `none` can therefore rule models out. Some providers offer zero retention through approval or enrollment programs.

**Zero retention has a stated limit.** The AWS Service Terms still apply to content that automated systems flag as possible child sexual abuse material. If abuse detection flags a possible violation, AWS may ask how you use the service, and can suspend access if you do not comply or respond.

```bash
aws bedrock put-account-data-retention --mode none --region us-east-1
```

To stop others loosening the setting, deny the write actions with the `bedrock:DataRetentionMode` condition key, typically in a service control policy. This one allows only `none` on the `bedrock-runtime` side:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Deny",
      "Action": [
        "bedrock:PutAccountDataRetention",
        "bedrock:CreateProject",
        "bedrock:UpdateProject"
      ],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": { "bedrock:DataRetentionMode": "none" },
        "Null": { "bedrock:DataRetentionMode": "false" }
      }
    }
  ]
}
```

The project actions are included because a project's mode overrides the account's. The `Null` test limits the deny to calls that set a mode, so renaming a project still works. Creating a project always sets a mode (`inherit` by default), so under this policy it must specify `none`. A matching statement with `bedrock-mantle:` actions and condition key covers the other endpoint.

## Private connectivity

By default, an application reaches Bedrock at a public service endpoint. An **interface VPC endpoint** (AWS PrivateLink) puts network interfaces for Bedrock in your subnets, so traffic needs no internet gateway, NAT device, VPN or Direct Connect, and callers need no public IP addresses. How interface endpoints and private subnets work was covered with Lambda VPC access.

Bedrock has separate endpoint services, and you must create the one that matches the APIs you call:

| Service name ends in | APIs |
| --- | --- |
| `bedrock` | Control plane, such as managing guardrails |
| `bedrock-runtime` | `InvokeModel`, `Converse` and other runtime calls |
| `bedrock-agent` | Building agents |
| `bedrock-agent-runtime` | Invoking agents |

The full name has the form `com.amazonaws.<region>.bedrock-runtime`. There is also one for `bedrock-mantle`. A function that only calls models needs `bedrock-runtime`; an endpoint for `bedrock` would not carry its inference calls.

With **private DNS** enabled, the normal Regional hostname resolves to the endpoint, so the code does not change. Without it, the client must be told the endpoint's address:

```python
client = boto3.client(
    "bedrock-runtime",
    region_name="us-east-1",
    endpoint_url="https://<vpce-id>.bedrock-runtime.us-east-1.vpce.amazonaws.com",
)
```

## Two controls that are easy to confuse

An **endpoint policy** is attached to the endpoint. The default allows full access to Bedrock through it; a custom policy narrows the principals, actions and resources usable **through that endpoint**. It does not give an identity permissions it lacks, and it says nothing about requests that go another way.

To require that a role's calls come through your endpoint, put a condition in an **IAM policy** on `aws:SourceVpce`, which is present only when a request uses a VPC endpoint:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Deny",
      "Action": ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": { "aws:SourceVpce": "vpce-0123456789abcdef0" }
      }
    }
  ]
}
```

A request from the internet has no such key, so the negated operator matches and the request is denied. That includes the console. Network details are removed when an AWS service calls on your behalf, so check which services use the role before adding this.

Do not use `aws:SourceIp` for the same job. It is **not present** for requests made through a VPC endpoint.

## How the exam asks

Stems usually give a compliance rule and ask for the matching control.

- *Traffic to the model must not cross the public internet.* Interface endpoint for `bedrock-runtime`. A NAT gateway is still the public endpoint.
- *No code changes.* Enable private DNS on the endpoint.
- *Calls that do not come through the endpoint must fail.* IAM condition on `aws:SourceVpce`. An endpoint policy alone does not stop them.
- *Model providers must not see prompts.* That is how Bedrock is built; no endpoint or key is needed for it.
- *AWS must not retain inputs or outputs.* Retention mode `none`, enforced by policy. Trap: assuming a KMS key or a VPC endpoint changes what is retained.
- *A model stopped working after tightening retention.* The model requires a higher mode.

## Recap

- Providers have no access to the accounts where their models run.
- Retention is a mode per Region and endpoint; project beats account beats model default.
- Match the endpoint service to the API: `bedrock-runtime` for inference.
- Endpoint policies limit what goes through; `aws:SourceVpce` requires that it goes through.
- Keep sensitive data out of tags and names.

## Sources

- [Data protection in Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html)
- [Data encryption in Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/data-encryption.html)
- [Content filters (text)](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-content-filters.html)
- [Data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)
- [Amazon Bedrock abuse detection](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html)
- [Use AWS PrivateLink to create a private connection](https://docs.aws.amazon.com/bedrock/latest/userguide/vpc-interface-endpoints.html)
- [Request access to models](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html)
- [AWS global condition context keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html)
