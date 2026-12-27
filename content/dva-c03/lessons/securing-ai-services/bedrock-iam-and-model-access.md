## The actions that matter

Amazon Bedrock is secured like other AWS services: identities get permissions from IAM policies, actions of the control plane and `bedrock-runtime` start with `bedrock:` (the separate `bedrock-mantle` endpoint has its own prefix), and nothing is allowed until a policy allows it. The policy language and how a request is evaluated belong to the IAM policies topic. What is particular to Bedrock is which action stands behind which API call, and which resource ARN it names.

| API call | Action that controls it |
| --- | --- |
| `InvokeModel`, `Converse` | `bedrock:InvokeModel` |
| `InvokeModelWithResponseStream`, `ConverseStream` | `bedrock:InvokeModelWithResponseStream` |
| `CreateModelInvocationJob` (batch) | `bedrock:CreateModelInvocationJob` |

The first two rows are the ones to remember. `Converse` has no separate permission to grant: it rides on `bedrock:InvokeModel`, so denying `InvokeModel` blocks `Converse` as well. A policy written for one API therefore covers the other. The documentation also lists `bedrock:Converse` and `bedrock:ConverseStream` as names you may add to a deny list to be explicit.

## Scoping to a model

Model access is scoped with the `Resource` element. The ARN shape depends on what you invoke:

- **Foundation model**: `arn:aws:bedrock:<region>::foundation-model/<model-id>`. The account field is empty, because the model is not a resource in your account.
- **Inference profile**: `arn:aws:bedrock:<region>:<account-id>:inference-profile/<id>`.
- **Provisioned model**: `arn:aws:bedrock:<region>:<account-id>:provisioned-model/<name>`.

To limit a role to one model, name that model and, if the application calls it through an inference profile, the profile too. With a cross-Region inference profile, inference can run in a Region other than the one you called, so this example leaves the Region of the model ARN open, as AWS's playground policy does:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
      "Resource": [
        "arn:aws:bedrock:*::foundation-model/<model-id>",
        "arn:aws:bedrock:us-east-1:111122223333:inference-profile/<profile-id>"
      ]
    }
  ]
}
```

Attach it to the role your code runs as, such as a Lambda execution role. Bedrock accepts temporary credentials, so the application needs no stored keys.

Some Bedrock actions touch more than one resource. Associating a knowledge base with an agent, for example, needs permission on both the agent and the knowledge base. Bedrock also supports tags in policy conditions (attribute-based access control).

Resource-based policies are narrower: among other things, they can be attached to **guardrails** and guardrail inference profiles. They matter for sharing a guardrail across accounts, where the guardrail's policy and the caller's identity policy must both allow the call.

## AWS managed policies

The managed policies are a starting point, not a finished design:

- **`AmazonBedrockFullAccess`** grants `bedrock:*` on all resources, plus some supporting permissions. It is an administrator's policy. Its `iam:PassRole` statements are limited to certain role names and to passing them to particular services.
- **`AmazonBedrockLimitedAccess`** covers common operations, including invoking models on all resources and creating and deleting some resources.
- **`AmazonBedrockReadOnly`** views resources.

An application that only calls one model needs none of the first two. AWS's guidance is to start from managed policies if it helps and then write a customer managed policy with only what the workload uses.

## Getting access to a model

In commercial Regions, access to most models needs no request: the first invocation starts the setup. For third-party models sold through AWS Marketplace, Bedrock subscribes the account in the background on that first call. Three things follow.

- The identity making that **first** call needs `aws-marketplace:Subscribe`, `aws-marketplace:ViewSubscriptions` and `aws-marketplace:Unsubscribe`. Once the model is enabled for the account, other users invoke it with no Marketplace permissions.
- Setup is not instant. It can take up to 15 minutes, during which calls may succeed and then fail with `AccessDeniedException` if a prerequisite such as a payment method was missing. Verify access before production traffic depends on it.
- Models from providers such as Amazon, Meta and Mistral AI are not sold through Marketplace and have no subscription to control.

Some providers add a step, such as Anthropic's one-time use case form for older models, and some models need extra access that AWS grants per account.

### Blocking a model

Because subscription is automatic, denying `aws-marketplace:Subscribe` does not block a model: once any identity has subscribed, the model is available to the account without that permission. Cancelling the subscription does not block it either, since the next call by an identity that may subscribe brings it back. To block a model, **deny the invoke actions** on its ARN:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Deny",
      "Action": "bedrock:*",
      "Resource": "arn:aws:bedrock:*::foundation-model/<model-id>"
    }
  ]
}
```

A deny works whether or not the account is subscribed. It can sit on identities or in a service control policy; SCPs do not apply to the organization's management account. Models reached through the separate `bedrock-mantle` endpoint use `bedrock-mantle:` actions and need their own deny statement. Those actions take no model ARN, so the statement is scoped with the `bedrock-mantle:Model` condition key instead.

## API keys

Bedrock also accepts **API keys**: bearer tokens sent in the `Authorization` header instead of a signature made with AWS credentials.

| Type | Lifetime | Intended for |
| --- | --- | --- |
| Short-term | Up to 12 hours, or your session if shorter | Production |
| Long-term | Until a date you set | Exploration only |

A short-term key has the permissions of the principal that generated it. A long-term key belongs to an IAM user that is created for it, so it is a long-lived secret like an access key. A short-term key generated in the console works only in the Region where you generated it. You control keys with IAM: to stop an identity using them, deny both `bedrock:CallWithBearerToken` and `bedrock-mantle:CallWithBearerToken`, one for each endpoint. Add the `bedrock:bearerTokenType` or `bedrock-mantle:bearerTokenType` condition (`SHORT_TERM` or `LONG_TERM`) to target one type, and restrict who can create long-term keys through `iam:CreateServiceSpecificCredential`. If a long-term key leaks, deactivate, reset or delete it. For a short-term key, invalidate the session that created it or deny the `CallWithBearerToken` actions.

## Service roles

Some features, such as agents, knowledge bases, batch inference and model customization, have Bedrock act on your behalf by assuming a **service role**. Two risks come with that.

**Passing too much.** The person who configures the feature needs `iam:PassRole`. If they can pass a role that is more powerful than they are, they can get Bedrock to do what they cannot, for example invoke a model they are denied by creating an evaluation job that uses it. Scope `PassRole` to specific roles, as the IAM policies topic describes.

**Confused deputy.** The role trusts the Bedrock service, so restrict *on whose behalf* Bedrock may assume it. This trust policy is for model customization; other features need their own resource type in the `aws:SourceArn`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "bedrock.amazonaws.com" },
      "Action": "sts:AssumeRole",
      "Condition": {
        "StringEquals": { "aws:SourceAccount": "111122223333" },
        "ArnEquals": {
          "aws:SourceArn": "arn:aws:bedrock:us-east-1:111122223333:model-customization-job/*"
        }
      }
    }
  ]
}
```

`aws:SourceArn` with a full ARN is the tightest form. Use wildcards for parts you do not know, and `aws:SourceAccount` to allow any resource in one account.

## How the exam asks

Scenarios state who must be able to call which model, then add a constraint such as least privilege or no long-term credentials.

- *Allow one application to call one model.* A customer managed policy with invoke actions on that ARN. `AmazonBedrockFullAccess` is far too broad.
- *A role has `bedrock:Converse` only and gets denied.* Grant `bedrock:InvokeModel`.
- *Nobody may use a particular model.* Deny invocation on its ARN. Trap: denying the Marketplace subscription or cancelling it.
- *First call to a new third-party model fails with access denied.* Check the caller's Marketplace permissions and the other prerequisites.
- *Production code authenticates with a Bedrock API key.* Use temporary role credentials, or short-term keys if a bearer token is required. Trap: a long-term key stored in an environment variable.
- *Restrict which roles a developer can give to Bedrock.* `iam:PassRole`, not the role's trust policy.

## Recap

- `Converse` is authorized by `bedrock:InvokeModel`; `ConverseStream` by `bedrock:InvokeModelWithResponseStream`.
- Scope to model and inference profile ARNs; foundation model ARNs have no account ID.
- Marketplace permissions matter only when a model is first enabled; to block a model, deny invocation.
- Short-term API keys for production, long-term only to explore.
- Service roles need a narrow `PassRole` and source conditions in the trust policy.

## Sources

- [How Amazon Bedrock works with IAM](https://docs.aws.amazon.com/bedrock/latest/userguide/security_iam_service-with-iam.html)
- [Identity-based policy examples for Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/security_iam_id-based-policy-examples.html)
- [AWS managed policies for Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/security-iam-awsmanpol.html)
- [Request access to models](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html)
- [Amazon Bedrock API keys](https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys.html)
- [Service roles for Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/security-iam-sr.html)
- [Cross-service confused deputy prevention](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-service-confused-deputy-prevention.html)
