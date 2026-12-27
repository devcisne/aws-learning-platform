## Why a secret should not live with the code

A password written into source code is visible to anyone who can read the code, and changing it means editing and redeploying every application that uses it. A managed store fixes both problems. The application holds only the **name** of the secret and asks for the value at run time, so who may read it is decided by IAM, and changing the value needs no deployment.

AWS gives you two stores that the exam likes to set against each other: **AWS Secrets Manager** and **Parameter Store**, a capability of Systems Manager. Both keep named values, use IAM for permissions and can encrypt with AWS KMS. They differ in what they are built to do.

Some things have a better home. For AWS credentials the documentation points to IAM, for encryption keys to KMS, and for certificates and their private keys to AWS Certificate Manager. Roles and temporary credentials, and encryption and certificates, have their own topics.

If a secret is already hardcoded, moving it is not enough. It has been exposed to everyone who saw the code, so also **rotate** it, which makes the old value stop working.

## What Secrets Manager stores

A **secret** is a secret value, as a string or binary, plus metadata: an ARN, a name, a description, tags, an optional resource policy, the KMS key that encrypts it and any rotation settings. To keep several related values together, store a JSON string:

```json
{
  "engine": "mysql",
  "host": "orders.example.com",
  "username": "orders_app",
  "password": "EXAMPLE-PASSWORD",
  "dbname": "orders"
}
```

The structure matters when rotation is on: a rotation function expects particular keys and fails if one is missing.

Secrets Manager appends six random characters to the name in the ARN. If you delete a secret and create another with the same name, the ARN differs, so permissions written for the old ARN do not carry over to the new one.

### Versions and staging labels

Every change of value creates a new **version**. Secrets Manager does not keep a numbered history to browse. It tracks versions through **staging labels**:

| Label | Points to |
| --- | --- |
| `AWSCURRENT` | The version returned by default |
| `AWSPREVIOUS` | The version before it |
| `AWSPENDING` | The version being created during rotation |

You can add labels of your own. Versions with no label are considered deprecated. Secrets Manager removes them only once there are more than 100, and never a version created less than 24 hours ago. Because applications ask for a label, implicitly `AWSCURRENT`, rotation can prepare a new value on the side and switch to it by moving a label.

A secret can also be **replicated** to other Regions, for disaster recovery or to read it close to the application. The replica stays linked to the primary.

## What Parameter Store stores

A **parameter** is any named piece of configuration: an endpoint URL, an image ID, a license key, a list. There are three types:

- `String`: plain text.
- `StringList`: a comma-separated list of plain-text values.
- `SecureString`: the value is encrypted with KMS. The name stays in plain text.

Names can form a **hierarchy** with forward slashes, up to 15 levels, such as `/orders/prod/db/host`. That lets one application ask for the parameters at a level of a path, and lets IAM grant a path instead of a list of names.

```bash
aws ssm put-parameter \
  --name /orders/prod/payment/api-url \
  --type String \
  --value https://payments.example.com

aws ssm get-parameters-by-path --path /orders/prod/payment --with-decryption
```

A `SecureString` comes back still encrypted unless the request asks for decryption with `WithDecryption` (`--with-decryption` in the CLI). Code that forgets it receives ciphertext and fails in a confusing place, for example at the database login.

Parameter Store keeps the 100 most recent versions of each parameter. An update takes effect on the next read: there is no gradual rollout and no automatic rollback. When a bad value could cause an outage, AWS AppConfig adds validation, gradual deployment and rollback on a CloudWatch alarm, which the configuration and environments topic covers.

### Standard and advanced tiers

Each parameter has a tier.

| Feature | Standard | Advanced |
| --- | --- | --- |
| Parameters per account and Region | 10,000 | 100,000 |
| Maximum value size | 4 KB | 8 KB |
| Parameter policies | No | Yes |
| Share with other accounts | No | Yes |
| Extra charge | None | Yes |

Standard is the default. **Parameter policies** can, for example, enforce an expiration or notify you when a value has not been rotated in time. You can upgrade a parameter from standard to advanced but never downgrade it; to go back, delete it and create it again. Tiers control storage and features, not how many requests per second you may make, which is a separate throughput setting.

Each account and Region also has a **default tier**, used when a new parameter does not name one: standard, advanced or Intelligent-Tiering, which can move a parameter to the advanced tier for you when it needs an advanced feature. Changing the default leaves existing parameters as they are. Because an upgrade cannot be undone and advanced parameters are billed, think before making advanced the default.

## Choosing between them

| Need | Choose |
| --- | --- |
| Automatic rotation of a credential | Secrets Manager |
| Database passwords, API keys, OAuth tokens | Secrets Manager |
| Cross-account access with fine-grained audit of a secret | Secrets Manager |
| Endpoints, flags, IDs and other plain settings | Parameter Store |
| Low-risk encrypted value at no extra charge | Parameter Store standard `SecureString` |

The deciding feature is usually **rotation**: Parameter Store has none, and Secrets Manager has it built in with database integrations. The deciding constraint in the other direction is **cost**: standard parameters carry no additional charge, while Secrets Manager bills per secret per month and per API call. The documentation recommends Secrets Manager for real credentials even though a `SecureString` would encrypt them.

A change notification or an expiration policy in Parameter Store is not rotation. It can tell you that a value is old; it does not create a new password in your database.

### Reading a secret through Parameter Store

Many services already know how to read a parameter. Parameter Store can pass such a request through to Secrets Manager when the name starts with the reserved path `/aws/reference/secretsmanager/`:

```bash
aws ssm get-parameter \
  --name /aws/reference/secretsmanager/orders/prod/db \
  --with-decryption
```

Parameter Store keeps nothing about the secret. The secret's IAM policies still apply, so this does not widen access, and you can select a version or a staging label. The limits: only `GetParameter` and `GetParameters` work, not `GetParametersByPath` or `DescribeParameters`, and these references have no parameter versioning or history.

## How the exam asks

- *Credentials that must rotate automatically.* Secrets Manager. A `SecureString` encrypts but does not rotate.
- *Plain configuration, or lowest cost, with no rotation requirement.* Parameter Store, standard tier.
- *A value larger than 4 KB in Parameter Store.* Advanced tier, up to 8 KB, at a charge.
- *Code that reads parameters must also read a secret, with the same API.* The `/aws/reference/secretsmanager/` path.
- *A password was found in the repository.* Store it in a secret **and** rotate it. Moving the old value alone leaves it usable.
- **Trap:** thinking encryption at rest solves a rotation requirement, or that the advanced tier raises request throughput.
- **Trap:** expecting a plaintext `SecureString` without asking for decryption.

## Recap

- The application holds a name; the value is fetched at run time under IAM.
- Secrets Manager: rotation, staging labels, replication. `AWSCURRENT` is the default.
- Parameter Store: `String`, `StringList`, `SecureString`, hierarchies, no rotation.
- Standard is free of extra charge with 4 KB values; advanced costs money, holds 8 KB and cannot be downgraded.

## Sources

- [What is AWS Secrets Manager?](https://docs.aws.amazon.com/secretsmanager/latest/userguide/intro.html)
- [What's in a Secrets Manager secret?](https://docs.aws.amazon.com/secretsmanager/latest/userguide/whats-in-a-secret.html)
- [Move hardcoded secrets to AWS Secrets Manager](https://docs.aws.amazon.com/secretsmanager/latest/userguide/hardcoded.html)
- [Troubleshoot AWS Secrets Manager rotation](https://docs.aws.amazon.com/secretsmanager/latest/userguide/troubleshoot_rotation.html)
- [AWS Systems Manager Parameter Store](https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-parameter-store.html)
- [Choosing parameter tiers](https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-advanced-parameters.html)
- [Working with parameter hierarchies](https://docs.aws.amazon.com/systems-manager/latest/userguide/sysman-paramstore-hierarchies.html)
- [KMS encryption for SecureString parameters](https://docs.aws.amazon.com/systems-manager/latest/userguide/secure-string-parameter-kms-encryption.html)
- [Referencing Secrets Manager secrets from Parameter Store](https://docs.aws.amazon.com/systems-manager/latest/userguide/integration-ps-secretsmanager.html)
