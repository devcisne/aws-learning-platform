## Code without keys

Well-written AWS code usually says nothing about credentials:

```python
import boto3

s3 = boto3.client("s3")
```

When the client needs to sign a request, the SDK looks for credentials in a series of places and **stops at the first one that yields valid credentials**. This is the **credential provider chain**. The same code then runs on a laptop with your developer profile and in production with a role, with no change and no secret in the repository.

The exact chain and its order differ between SDKs, and not every SDK supports every provider. The sources they usually include are:

| Source | Where the credentials come from |
| --- | --- |
| Access keys | Environment variables or shared files |
| Web identity | An OIDC token exchanged for a role |
| Assume role | Another credential, used to assume a role |
| IAM Identity Center | Your workforce sign-in |
| Login | A console session you are signed in to |
| Container provider | ECS task role or EKS Pod Identity |
| IMDS provider | The EC2 instance profile |
| Process provider | An external program |

Do not read this table as an order of precedence. What you can rely on is below.

## Precedence you can rely on

1. **Values set in code win.** If you pass keys to a client, the chain is not consulted for them.
2. **Environment variables override the shared files.**
3. On the CLI, a command-line parameter overrides both. In particular, naming `--profile` makes the CLI use the file's profile and skip the environment credentials.
4. **The EC2 metadata provider is checked late**, after several other providers. A client already configured with valid credentials never uses it.

The fourth rule explains a classic failure. Someone copies access keys to an EC2 instance, into variables or a credentials file, to test something. The application keeps using those keys and ignores the instance role. It may get `AccessDenied` for actions the role allows, or work with far more access than intended. The fix is to remove the leftover keys, not to change the role.

Hard-coded keys are the same problem made permanent: they override everything, travel with the code, and do not rotate.

## Shared config and credentials files

The SDKs and CLI share two plain-text files, `config` and `credentials`, organized into **profiles**. `[default]` is used when no profile is named. Select another with the `AWS_PROFILE` environment variable or in code.

```ini
# config: named profiles carry the "profile" prefix
[profile dev]
region = us-east-2

# credentials: no prefix
[dev]
aws_access_key_id=...
aws_secret_access_key=...
aws_session_token=...
```

Details that cause bugs:

- A named profile does **not** inherit from `[default]`. A setting missing from the named profile is simply unset.
- If both files give credentials for the same profile name, the `credentials` file wins.
- Temporary credentials need all three values, including `aws_session_token`. The environment form is `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN`.
- On a server running several applications, use named profiles; anyone changing `default` affects them all.

## Where a role comes from on AWS compute

On AWS compute you attach a role to the resource and let the chain find it.

- **Lambda** places the execution role's temporary credentials in the three environment variables above. (With SnapStart, several SDKs get them through the container provider instead.)
- **Amazon ECS** sets `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`, and the SDK fetches the **task role's** credentials from a local address. Use a task role so each task has its own permissions.
- **Amazon EKS** with Pod Identity sets `AWS_CONTAINER_CREDENTIALS_FULL_URI` and `AWS_CONTAINER_AUTHORIZATION_TOKEN_FILE`.
- **EC2** serves instance profile credentials from the instance metadata service. SDKs use version 2 of that service (IMDSv2), which is session-token based, by default. Some fall back to version 1 on certain errors; others have no version 1 support at all.

Setting `AWS_EC2_METADATA_DISABLED=true` stops the SDK from asking the metadata service at all, useful where that address could be impersonated. On an instance that depends on its role, it removes the credentials.

## Letting the SDK assume a role

You do not have to call `AssumeRole` and copy the results. Describe the role in a profile:

```ini
[profile reports]
role_arn = arn:aws:iam::222233334444:role/report-reader
source_profile = dev
role_session_name = report-job
```

`source_profile` names the profile whose credentials make the call. On compute, use `credential_source` instead, with `Ec2InstanceMetadata`, `EcsContainer` or `Environment`. A profile cannot have both.

```python
import boto3

# The provider assumes the role and renews the session before it expires
session = boto3.Session(profile_name="reports")
s3 = session.client("s3")
```

The same profile can set `external_id`, `mfa_serial` and `duration_seconds`, subject to SDK support: the Java 2.x SDK, for example, does not support the last two. If the source profile itself assumes a role, the SDK assumes each in turn, and that chain is limited to one hour per session. `web_identity_token_file`, used in place of a source, makes the SDK call `AssumeRoleWithWebIdentity` with the token in that file.

## Caching and refresh

The SDK caches temporary credentials and refreshes them **before** they expire, for the assume role, container, IMDS, IAM Identity Center and similar providers. Custom and process providers keep their own behavior. Current SDK versions work like this:

- In an early **advisory window**, sized from the credentials' lifetime, the SDK tries to refresh, without blocking the request where it can.
- One minute before expiry, the **mandatory window**, the request waits for the refresh attempt.
- If a refresh fails for a recoverable reason, such as an unreachable source, the SDK keeps signing with the cached credentials and retries after a randomized delay: 1 to 10 minutes while plenty of lifetime remains, shorter as expiry nears. This is **static stability**. After the credentials expire, whether requests still succeed depends on the source; many services reject them until a refresh succeeds.
- A **non-recoverable** failure, such as an expired IAM Identity Center sign-in, is raised immediately so that you can fix it.
- If a service answers `ExpiredToken`, the SDK discards the cache, refreshes and retries. It does **not** do this for `AccessDenied`, which is a permissions problem.

This is why you should reuse clients and leave refreshing to the provider. If you pass the output of `AssumeRole` to a client as fixed values, the SDK has nothing to renew them with.

## How the exam asks

- **"Works on the laptop, fails on EC2" or the reverse.** Identify which source in the chain is supplying credentials on each.
- **The instance role seems ignored.** Keys in code, variables or a file take precedence.
- **"Most secure way to give the application credentials."** An IAM role, picked up by the default chain. Not keys in environment variables, Parameter Store or the image.
- **"Without code changes."** Change the environment or profile, or attach a role, instead of building credentials in code.
- **A long-running process fails after an hour.** It holds fixed temporary credentials. Use a refreshing provider.
- **A container needs permissions of its own.** An ECS task role or EKS Pod Identity, not a bigger instance role.
- **A named profile has no region.** It does not inherit from `default`.

## Recap

- The chain stops at the first valid source; its full order is SDK-specific.
- Code beats environment variables, which beat shared files.
- Leftover keys override an instance role.
- Lambda, ECS, EKS and EC2 deliver role credentials differently, all found automatically.
- A profile with `role_arn` lets the SDK assume and renew a role.
- Refresh happens before expiry; `AccessDenied` never triggers it.

## Sources

- [AWS SDKs and Tools standardized credential providers](https://docs.aws.amazon.com/sdkref/latest/guide/standardized-credentials.html)
- [Using environment variables to globally configure AWS SDKs and tools](https://docs.aws.amazon.com/sdkref/latest/guide/environment-variables.html)
- [Using shared config and credentials files](https://docs.aws.amazon.com/sdkref/latest/guide/file-format.html)
- [Assume role credential provider](https://docs.aws.amazon.com/sdkref/latest/guide/feature-assume-role-credentials.html)
- [Container credential provider](https://docs.aws.amazon.com/sdkref/latest/guide/feature-container-credentials.html)
- [IMDS credential provider](https://docs.aws.amazon.com/sdkref/latest/guide/feature-imds-credentials.html)
- [Credential refresh behavior](https://docs.aws.amazon.com/sdkref/latest/guide/feature-credential-refresh.html)
- [Use temporary credentials with AWS resources](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_use-resources.html)
- [Defining permissions with an execution role](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html)
- [Working with Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html)
