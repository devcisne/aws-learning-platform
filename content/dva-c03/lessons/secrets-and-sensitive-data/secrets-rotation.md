## What rotation has to do

Rotating a database password means changing it in **two places** that cannot be updated in one step: the database and the secret. Do it carelessly and applications read a password that the database no longer accepts. Everything about rotation design, the labels, the steps and the strategies, is about surviving that gap.

Secrets Manager offers two mechanisms.

| Mechanism | Who changes the credential | Use it for |
| --- | --- | --- |
| Managed rotation | The owning service; no function of yours | Supported service credentials |
| Rotation by Lambda function | A Lambda function that Secrets Manager calls | Other secrets |

**Managed rotation** covers, among others, the master user credentials of Amazon RDS, Aurora and DocumentDB, Redshift admin passwords and Cognito app client secrets. There is nothing to deploy, and you create the secret through the owning service. It typically completes within a minute, but it is not gap-free: during rotation, new connections may still receive the previous credentials. The documentation advises that applications connect as a database user with only the privileges they need, not as the master user.

With a **Lambda rotation function** you pay for its invocations. Secrets Manager provides templates for several secret types; for anything else you write the function yourself, starting from the generic template.

## When rotation happens

You give a schedule as a `rate()` or `cron()` expression in UTC, and optionally a window length. Secrets Manager rotates at some moment inside the window, so do not design around an exact time. The shortest interval is every four hours.

The rotation rules of a secret, as passed to `rotate-secret`, look like this:

```json
{ "ScheduleExpression": "cron(0 16 1,15 * ? *)", "Duration": "2h" }
```

This schedule opens a two-hour window at 16:00 UTC on the 1st and 15th of each month. If you also change the value by hand while rotation is on, Secrets Manager counts that as a rotation when it works out the next date.

## The four steps

Secrets Manager invokes the same function several times, once per step. Each event carries the secret's ARN, the step, and a `ClientRequestToken` that identifies the new version.

| Step | What the function does |
| --- | --- |
| `createSecret` | Generates a new value and stores it as `AWSPENDING` |
| `setSecret` | Changes the credential in the database to match |
| `testSecret` | Uses the pending value to access the database |
| `finishSecret` | Moves `AWSCURRENT` to the new version |

Applications keep receiving `AWSCURRENT` until the last step, when the old version becomes `AWSPREVIOUS`.

A step can fail and be run again, and Secrets Manager retries the whole rotation several times while the window is open. So each step must be **idempotent**: a retry of `createSecret` must not invent a second password after the database has already been changed. This sketch of the first step reuses what an earlier attempt stored:

```python
import json

def create_secret(client, arn, token):
    current = client.get_secret_value(SecretId=arn, VersionStage="AWSCURRENT")
    try:
        client.get_secret_value(SecretId=arn, VersionId=token, VersionStage="AWSPENDING")
        return  # an earlier attempt already generated the value
    except client.exceptions.ResourceNotFoundException:
        pass

    secret = json.loads(current["SecretString"])
    secret["password"] = client.get_random_password(
        ExcludeCharacters="/@\"'\\"   # characters the database may reject
    )["RandomPassword"]
    client.put_secret_value(
        SecretId=arn,
        ClientRequestToken=token,
        SecretString=json.dumps(secret),
        VersionStages=["AWSPENDING"],
    )
```

Using the token as the version ID is what makes this safe: one rotation request can only ever produce one pending version.

When a function rotates using an assumed role, or rotates a secret in another account, the event also carries a `RotationToken`, which the function must pass to `put_secret_value`.

### Writing a safe function

- Before changing anything, check that the current credential works and that the current and pending values point to the same host. Check the username too: with single user rotation it must be the same, and with alternating users (below) it must be the other user of the pair. The function has powerful access, and these checks stop it from being tricked into changing something else.
- Use parameterized queries for statements sent to a database.
- Do not log the secret. Debug output goes to CloudWatch Logs.
- Do not remove `AWSPENDING` in the function before the rotation finishes, or with a separate API call, because that can look like a rotation that never completed. A pending label left on a different version from `AWSCURRENT` makes later rotations fail as "already in progress". When a rotation keeps failing, clearing that label and retrying is a documented fix.

## Single user or alternating users

For database credentials there are two strategies.

**Single user** changes the password of one user. It is the simplest and suits most cases. Open connections are not dropped, but between `setSecret` and `finishSecret` the database expects the new password while the secret still returns the old one. A new connection in that gap can be refused, so retry with exponential backoff and jitter.

**Alternating users** keeps two users. The first rotation clones the original user, and each rotation after that changes the password of whichever user is **not** current, then makes it current. The credential applications are holding stays valid, so there is much less chance of a refused connection, which is why this is the strategy for **high availability**. It is not a guarantee: where a password change takes time to reach all database servers, new credentials can be refused for a moment, so keep the retry.

Its costs:

- Cloning needs a superuser, whose credentials live in a **second secret**.
- A permission change to one user must be repeated on the other.
- It is not suitable if a clone would not get the same permissions, or for credentials of people working interactively.

Valid does not mean valid forever. The next rotation changes the other user's password, so a client must still pick up the new secret within one rotation interval.

## When rotation fails

Start with the function's CloudWatch logs. The function needs two network paths, and a function in a VPC is where they break.

1. **To Secrets Manager.** Use the public endpoint if the function has internet access; otherwise add a Secrets Manager VPC endpoint (preferred) or a NAT gateway. A log that stops after "Found credentials in environment variables" and runs to the timeout points here.
2. **To the database.** Run the function in the database's VPC and let the security groups allow the traffic in both directions of the connection: out from the function and in to the database.

Other causes to recognize:

| Symptom | Likely cause |
| --- | --- |
| Access to KMS is not allowed | No permission on the secret's key |
| Key is missing from secret JSON | The secret lacks a field the function expects |
| `setSecret` cannot log in | No network path, or wrong stored credentials |
| Steps repeat without finishing | Concurrency settings too low |

For the last one, a rotation function with reserved concurrency of, say, 1 cannot take the repeated invocations. The documentation says to set it to at least 10 or leave it unreserved, and the same minimum applies to provisioned concurrency if you set it. Also avoid changing the secret through the API while a rotation is running.

## How the exam asks

- *Rotate RDS master credentials with the least operational effort.* Managed rotation.
- *Rotate a third-party API key with custom logic.* A Lambda rotation function.
- *Keep credentials valid during rotation, for high availability.* Alternating users, plus retries. A shorter window does not close the single user gap.
- *Rotation times out in a private subnet.* Secrets Manager VPC endpoint, and security groups to the database.
- *Which version does the application get during rotation?* `AWSCURRENT`, until `finishSecret`.
- **Trap:** a schedule rule or Parameter Store expiration notice as "rotation". Neither changes the database.

## Recap

- Managed rotation needs no function; otherwise a Lambda function runs four idempotent steps.
- `AWSPENDING` holds the new value until `AWSCURRENT` moves to it.
- Single user is simple with a brief gap; alternating users needs a superuser secret and greatly reduces it.
- The function needs a path to Secrets Manager **and** to the database, plus KMS permission.

## Sources

- [Managed rotation](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_managed.html)
- [Rotation by Lambda function](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_lambda.html)
- [Lambda rotation functions](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_lambda-functions.html)
- [Lambda function rotation strategies](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-strategy.html)
- [Rotation schedules](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_schedule.html)
- [Network access for a rotation function](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-function-network-access.html)
- [Troubleshoot rotation](https://docs.aws.amazon.com/secretsmanager/latest/userguide/troubleshoot_rotation.html)
- [Secrets Manager pricing and overview](https://docs.aws.amazon.com/secretsmanager/latest/userguide/intro.html)
