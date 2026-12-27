## Two locks on every secret

Reading an encrypted secret involves two services. The caller needs permission on the **secret** or parameter, and the value has to be decrypted with a **KMS key**. Either one can refuse. Many "the policy allows it, but I still get AccessDenied" scenarios are about the second lock.

The general rules of identity policies, resource policies and evaluation are in the IAM policies topic. This lesson is about how they apply to secrets and parameters.

## How Secrets Manager encrypts

Secrets Manager uses **envelope encryption**: KMS generates a data key, the data key encrypts the secret value, and the encrypted copy of the data key is stored with the secret. Each new value gets a new data key. When you read the secret, KMS decrypts the data key and Secrets Manager decrypts the value and returns it over TLS. Envelope encryption itself belongs to the encryption topic.

Only the value is encrypted this way. The secret's name, description, tags, rotation settings and key ARN are **not**, so never put anything sensitive in them.

You choose the key:

| Key | Choose it when |
| --- | --- |
| `aws/secretsmanager` (AWS managed) | Most cases; no charge for the key |
| Customer managed key | Another account must read the secret, or you need your own key policy |

Secrets Manager calls KMS on behalf of whoever is reading or writing. For a customer managed key, that principal therefore needs `kms:Decrypt` to read, and also `kms:GenerateDataKey` to create or change a value. A key policy can limit the key to requests that come through the service with the condition key `kms:ViaService`, or to one secret through the **encryption context**, which names the secret ARN and version ID.

If you switch a secret to another key, Secrets Manager re-encrypts the current, previous and pending versions, provided you can still decrypt with the old key. Those versions can then be decrypted with **either** the old or the new key, so changing the key does not by itself cut off the old one. To make the current value readable only through the new key, create a new version after the change.

## Granting access to a secret

Within one account you can grant `secretsmanager:GetSecretValue` in an identity policy or in a **resource policy** attached to the secret. A resource policy is convenient when several roles share one secret:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "AWS": "arn:aws:iam::111122223333:role/orders-app" },
    "Action": "secretsmanager:GetSecretValue",
    "Resource": "*"
  }]
}
```

The policy is attached to one secret and grants access to that secret, which is why `Resource` can be `"*"`. Give the application role only the read it needs, and keep creating, changing and rotating secrets in a separate administrator role.

### Another account

Cross-account reading needs **all** of these:

1. A resource policy on the secret that allows the other account's role.
2. A customer managed KMS key on the secret. `aws/secretsmanager` cannot be used across accounts.
3. A key policy that lets that role use the key (`kms:Decrypt`).
4. An identity policy on the role that allows `secretsmanager:GetSecretValue` on the secret ARN and `kms:Decrypt` on the key ARN.

A missing item means a refusal. The usual exam trap is a resource policy and identity policy that look right while the secret is still encrypted with the AWS managed key.

### Guarding the policies

Anyone allowed `secretsmanager:PutResourcePolicy` can rewrite who reads the secret, including granting more to themselves, so treat it as an administrator permission. To stop broad grants, call it with `BlockPublicPolicy` (`--block-public-policy` in the CLI), which rejects a resource policy that opens the secret too widely. A policy condition, `secretsmanager:BlockPublicPolicy`, can require people to use it.

To require network paths, write an explicit `Deny` with `StringNotEquals` on `aws:SourceVpc` or `aws:SourceVpce`, for use with an interface VPC endpoint. A condition on an `Allow` would not be enough, because other `Allow` statements would still apply. Be careful: AWS services that read the secret for you may not come through your endpoint and would be denied. Conditions on source IP addresses are riskier still, because a rotation function calls from an AWS-internal address and rotation fails.

If a resource policy trusts an AWS service principal, add `aws:SourceArn` and `aws:SourceAccount` to prevent a confused deputy.

### Access by tag

With attribute-based access control, one identity policy grants a role the secrets whose tag matches its own:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "secretsmanager:GetSecretValue",
    "Resource": "*",
    "Condition": {
      "StringEquals": {
        "aws:ResourceTag/project": "${aws:PrincipalTag/project}"
      }
    }
  }]
}
```

A new project then needs tags, not a new policy. Because tags now decide access, control who can change them.

## Granting access to parameters

Parameter permissions are IAM permissions on parameter ARNs, and a hierarchy makes them short. A role that may read the production settings of one application, including its encrypted values, needs:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ssm:GetParameter*",
      "Resource": [
        "arn:aws:ssm:us-east-1:111122223333:parameter/orders/prod",
        "arn:aws:ssm:us-east-1:111122223333:parameter/orders/prod/*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": "kms:Decrypt",
      "Resource": "arn:aws:kms:us-east-1:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
    }
  ]
}
```

The first ARN is the path itself, for `GetParametersByPath` calls on `/orders/prod`; the second covers what is below it.

The two tiers encrypt differently. For a standard `SecureString`, Parameter Store calls KMS `Encrypt` on the value directly. For an advanced one it uses envelope encryption, with a unique data key per value. Writing needs `ssm:PutParameter`, plus `kms:Encrypt` for a standard `SecureString` or `kms:GenerateDataKey` for an advanced one. Reading either kind decrypted needs `kms:Decrypt`. You cannot write access policies for the default `aws/ssm` key, so use a customer managed key when the key itself should decide who decrypts.

Parameter Store sends the parameter's ARN to KMS as encryption context. A `kms:Decrypt` statement with a condition on `kms:EncryptionContext:PARAMETER_ARN` therefore lets a role use a shared key for one parameter and no other.

### The path trap

A value can be returned by several operations: `GetParameter`, `GetParameters`, `GetParameterHistory` and `GetParametersByPath`. A deny has to cover all of them, which `ssm:GetParameter*` does.

`GetParametersByPath` has a further catch. It is authorized against the **path** you ask for. A deny on the ARN of `/orders/restricted/db-password` does not stop a call on `/orders` from returning it. To close that through Parameter Store alone, deny `ssm:GetParametersByPath` on every path above the parameter: `/orders/restricted`, `/orders` and `/`.

Two designs avoid the problem. Prefer narrow `Allow` statements over broad ones with denies, with sensitive values under their own path. And for `SecureString`, restrict `kms:Decrypt`: without it, no retrieval path yields the plaintext.

## Replicas and audit

Permissions have to work wherever a copy of the secret lives. When you replicate a secret into **another account**, the replica must be encrypted with a customer managed key in that account, because an AWS managed key cannot serve a cross-account request. The key policy of the replica's key has to let the primary account call `kms:Encrypt`, so that the value can be re-encrypted on its way over.

To see who used a secret, use **AWS CloudTrail**, which records Secrets Manager API calls as management events. The KMS calls made on your behalf are recorded too, and their encryption context carries the secret's ARN and version ID, so you can tell which secret a `Decrypt` was for. Parameter Store does the same with the parameter's ARN in the context. That context appears in logs in plain text, one more reason not to put sensitive words in names.

To keep the traffic itself private, create an **interface VPC endpoint** for Secrets Manager. Code in a private subnet then reaches the service without an internet gateway or a NAT gateway. The caller still needs every permission described above, and the endpoint can block a call by itself: its endpoint policy must allow the request, and its security group must allow traffic in from the caller. Creating it does not force anyone to use it; the `Deny` on `aws:SourceVpce` does that.

## How the exam asks

- *Read a secret from another account.* Resource policy, identity policy and a customer managed key whose key policy allows the role.
- *AccessDenied although `GetSecretValue` is allowed.* Check `kms:Decrypt` on the customer managed key.
- *Grant many teams access to their own secrets with few policies.* Tags with `aws:PrincipalTag`.
- *Deny one parameter, but it is still readable.* A path call above it, or another read operation; restrict `kms:Decrypt`.
- *Prevent public access to a secret.* `BlockPublicPolicy`.
- **Trap:** editing the key policy of an AWS managed key. You cannot.
- **Trap:** restricting a secret by source IP and then finding that rotation fails.

## Recap

- Access to the value and use of the key are separate permissions.
- Cross-account needs both accounts' permission and a customer managed key.
- Names, descriptions and tags are not encrypted.
- Deny all four parameter read actions, mind ancestor paths, and use `kms:Decrypt` as the stronger control.

## Sources

- [Secret encryption and decryption](https://docs.aws.amazon.com/secretsmanager/latest/userguide/security-encryption.html)
- [Secrets Manager resource-based policies](https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_resource-policies.html)
- [Secrets Manager cross-account access](https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html)
- [Control access to secrets using tags](https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access-abac.html)
- [Secrets Manager best practices](https://docs.aws.amazon.com/secretsmanager/latest/userguide/best-practices.html)
- [Move hardcoded secrets to AWS Secrets Manager](https://docs.aws.amazon.com/secretsmanager/latest/userguide/hardcoded.html)
- [KMS encryption for SecureString parameters](https://docs.aws.amazon.com/systems-manager/latest/userguide/secure-string-parameter-kms-encryption.html)
- [Restricting access to parameters and paths](https://docs.aws.amazon.com/systems-manager/latest/userguide/ps-restrict-parameter-access.html)
- [What is AWS Secrets Manager?](https://docs.aws.amazon.com/secretsmanager/latest/userguide/intro.html)
- [Network access for a rotation function](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-function-network-access.html)
- [Troubleshoot rotation](https://docs.aws.amazon.com/secretsmanager/latest/userguide/troubleshoot_rotation.html)
