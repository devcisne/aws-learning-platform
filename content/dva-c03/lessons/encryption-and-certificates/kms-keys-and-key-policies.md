## A key you use but never hold

AWS Key Management Service (AWS KMS) keeps your top-level encryption keys, called **KMS keys**, inside hardware security modules. The key material of a KMS key never leaves those modules unencrypted, so your code cannot download a symmetric KMS key and encrypt with it locally. To use one, you call AWS KMS. That single fact explains most of what follows: every use of a KMS key is an API request, so it can be authorized, denied, logged in AWS CloudTrail and throttled.

Most KMS keys you meet are **symmetric encryption** keys, which use 256-bit AES in Galois/Counter Mode. KMS also has asymmetric keys (the private key never leaves KMS unencrypted, but you can download the public key and use it outside AWS) and HMAC keys. When an AWS service or a scenario just says "a KMS key" for encrypting data, think symmetric.

## Three kinds of key

The first design choice is who controls the key.

| | Customer managed | AWS managed | AWS owned |
| --- | --- | --- | --- |
| Lives in your account | Yes | Yes | No |
| You change its policy | Yes | No | No |
| Audit in CloudTrail | Yes | Yes | No |
| Monthly fee | Yes | No | No |

A **customer managed key** is one you create. You control its key policy, IAM access and grants, you can enable, disable, tag, rotate and alias it, and you can schedule its deletion. It costs a monthly fee plus usage.

An **AWS managed key** is created in your account by a service, and is recognizable by an alias such as `aws/s3` or `aws/ebs`. You can view it, read its key policy and audit its use, but you cannot change anything about it: not the policy, not the rotation, not deletion. It can be used only for its own service, by principals in the same account. AWS describes it as a legacy type that has not been created for new services since 2021.

An **AWS owned key** lives in an account that the service controls. You pay nothing, see nothing and configure nothing. Many services use one for their default encryption.

The exam signal is the verb. "Control the key policy", "audit who used it and restrict it", "disable it", "choose the rotation schedule" or "share the data with another account" all point to a customer managed key. "Encrypt at rest with no key management and no key cost" points to an AWS owned key or the service's default.

## Naming a key

A KMS key has a **key ID** and a **key ARN**. You can also create an **alias**, a friendly name such as `alias/orders`, which has its own ARN. An alias can be re-pointed to another key, which is useful for replacing keys without editing code (see the rotation lesson). Aliases work in cryptographic operations such as `Encrypt` and `GenerateDataKey`, but not in management operations such as `DisableKey` or `ScheduleKeyDeletion`.

One detail matters across accounts: if you pass only a key ID or an alias name, AWS assumes the key is in **your** account. To use a key in another account in a cryptographic operation, pass its key ARN or alias ARN.

## The key policy decides

Every KMS key has a **key policy**, a resource-based policy attached to the key itself. It is Regional: it governs that key in that Region and nothing else. No principal, not even the account root user or the key's creator, has any permission on a key unless a key policy, IAM policy or grant allows it and nothing denies it.

The twist compared with other services, which you saw in the IAM lessons, is that **an IAM policy alone cannot allow access to a KMS key**. The key policy has to permit that. Without it, an IAM `Allow` has no effect, although an IAM `Deny` still works.

The way a key policy lets IAM do its job is this statement:

```json
{
  "Sid": "Enable IAM User Permissions",
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::111122223333:root" },
  "Action": "kms:*",
  "Resource": "*"
}
```

Read it carefully, because it is often misunderstood. The `:root` principal stands for the **account**, not only the root user. The statement does not by itself give any user or role permission to use the key. It lets the account delegate these permissions with IAM policies. It also protects against losing control of the key: if the only principal named in a policy is deleted, the key becomes unmanageable and you need AWS Support. Inside a key policy, `"Resource": "*"` means this key.

When you create a key **programmatically** without a policy, you get exactly this one statement. When you create it in the **console**, you also get statements for key administrators and key users. KMS also rejects a new policy that would stop the caller from updating the policy later, unless you bypass that safety check.

## Administrators and users

The console's default policy separates two roles.

- **Key administrators** manage the key: change the policy, enable and disable it, turn on rotation, schedule deletion. The statement does not give them cryptographic operations.
- **Key users** can call operations such as `Encrypt`, `Decrypt` and `GenerateDataKey`. A second statement lets them use the key through AWS services: it allows `CreateGrant`, `ListGrants` and `RevokeGrant`, only when `kms:GrantIsForAWSResource` is true.

The separation is weaker than it looks. An administrator who can change the key policy or create grants can give themselves usage rights. Treat permission to edit a key policy as permission to use the key.

## Another account

For a principal in account B to use a key in account A through policies, two things must be true:

1. The **key policy** in account A allows account B, or a specific role in it.
2. An **IAM policy** in account B allows that role to call the operation on the key's ARN.

Neither is enough alone. The key policy sets who *can* have access and which actions are available; the IAM policy decides who in account B actually gets them. If the key policy names specific roles, account B's administrators cannot extend access to others. The other route to access is a **grant** on the key, which can name a principal in another account (see the grants lesson).

```json
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::444455556666:role/ReportReader" },
  "Action": ["kms:Decrypt", "kms:DescribeKey"],
  "Resource": "*"
}
```

Only some operations work across accounts: cryptographic operations, `CreateGrant`, `DescribeKey`, `GetKeyRotationStatus`, `GetPublicKey`, `ListGrants`, `RetireGrant` and `RevokeGrant`. Granting another account anything else, such as `kms:ScheduleKeyDeletion`, has no effect. Never put `*` as the principal in an `Allow` unless conditions limit it.

## Narrowing use with conditions

KMS adds its own condition keys for key policies and IAM policies. A common one is `kms:ViaService`, which limits the key to requests that an AWS service makes on a principal's behalf:

```json
"Condition": {
  "StringEquals": { "kms:ViaService": "rds.us-west-2.amazonaws.com" }
}
```

A statement like this lets a role use the key through Amazon RDS in one Region while giving it no right, from that statement, to call `Decrypt` directly. AWS managed keys rely on this condition to stay tied to their service. Encryption context conditions are covered in the next lesson.

Lambda environment variables show the choice in practice: the default AWS managed key needs no setup, and a customer managed key is for when you need control. That is covered in "Configuring a function".

## How the exam asks about this

Expect a role that "has an IAM policy allowing `kms:Decrypt`" and still gets access denied, or a company that must control, audit or share a key.

- *IAM allows it, the call is still denied.* Check the key policy. It must allow the principal directly or enable IAM policies for the account.
- *Share encrypted data with another account.* Customer managed key, key policy in the owner account and IAM policy in the other. Editing an AWS managed key's policy is not possible.
- *One team manages keys, another encrypts data.* Separate administrator and user statements. Giving administrators `kms:*` removes the separation.
- *The key should be usable only through one service.* `kms:ViaService`, not a bucket or VPC setting.
- *The same policy for keys in two Regions.* Each key has its own Regional policy.
- *Trap: the root statement gives every user access.* It only delegates to IAM.
- *Trap: a key ID works from another account.* Use the key ARN or alias ARN.

## Recap

- KMS keys stay in KMS; using one is an API call.
- Customer managed: you control everything. AWS managed: view only, same account. AWS owned: invisible and free.
- The key policy is required; IAM allows work only if the key policy permits them.
- Cross-account needs the key policy and an IAM policy, and a customer managed key.
- Administrators manage, users encrypt, and whoever edits the policy can become a user.

## Sources

- [AWS KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/concepts.html)
- [AWS KMS cryptography essentials](https://docs.aws.amazon.com/kms/latest/developerguide/kms-cryptography.html)
- [Key policies in AWS KMS](https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html)
- [Default key policy](https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-default.html)
- [Allowing users in other accounts to use a KMS key](https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-modifying-external-accounts.html)
- [AWS KMS condition keys](https://docs.aws.amazon.com/kms/latest/developerguide/conditions-kms.html)
- [Rotate keys manually](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys-manually.html)
