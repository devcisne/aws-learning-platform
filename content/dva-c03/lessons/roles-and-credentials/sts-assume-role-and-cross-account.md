## What AssumeRole returns

The AWS Security Token Service (**STS**) creates temporary security credentials. Its `AssumeRole` operation takes the ARN of a role and a session name, checks that the caller may assume it, and returns four things:

- an access key ID,
- a secret access key,
- a **session token**,
- an expiration time.

They work like long-term keys with two differences: every request must carry the session token, and after expiry AWS rejects it. Credentials cannot be extended; you request new ones.

```python
import boto3

sts = boto3.client("sts")
ROLE_ARN = "arn:aws:iam::222233334444:role/report-reader"

def handler(event, context):
    creds = sts.assume_role(
        RoleArn=ROLE_ARN, RoleSessionName="report-job"
    )["Credentials"]
    # All three values are required; without the token the keys are rejected
    s3 = boto3.client(
        "s3",
        aws_access_key_id=creds["AccessKeyId"],
        aws_secret_access_key=creds["SecretAccessKey"],
        aws_session_token=creds["SessionToken"],
    )
    return s3.list_objects_v2(Bucket="amzn-s3-demo-bucket")["KeyCount"]
```

This calls STS on every invocation, so it never holds expired credentials. If you cache them to save calls, you must track the expiration and replace them in time. A client built once from fixed credentials starts failing when they expire. The lesson on the credential provider chain shows how to let the SDK do the renewing. If STS refuses the call, the error is raised before any client is created, so the code never falls through to the wrong identity.

The session name appears in the assumed-role ARN (`arn:aws:sts::222233334444:assumed-role/report-reader/report-job`) and in CloudTrail, which is how you tell callers of a shared role apart.

You must call `AssumeRole` with valid credentials of an IAM user or role. The account root user cannot assume roles.

## Crossing accounts takes two grants

Say an application in account **A** needs objects in account **B**. Account B owns the data, so it is the **trusting** account; A is the **trusted** one. You configure both sides.

1. **In B**, create a role whose permissions policy allows the S3 actions and whose trust policy names account A, or better the specific role in A.
2. **In A**, give the application's identity permission to call `sts:AssumeRole` on that role.

```json
{
  "Version": "2012-10-17",
  "Statement": {
    "Effect": "Allow",
    "Action": "sts:AssumeRole",
    "Resource": "arn:aws:iam::222233334444:role/report-reader"
  }
}
```

The first grant alone does nothing: trusting an account does not give anyone in it permission. The second alone does nothing either: A cannot grant itself access to B. Give the exact role ARN. A `Resource` of `*` would let the identity assume any role, in any account, that trusts account A.

At run time the application calls `AssumeRole` with B's role ARN, then uses the returned credentials. Its own policies are not consulted for those requests; only the role's permissions are.

## Inside one account

The two-grant rule is for crossing accounts. Within one account the trust policy must still allow the caller, and what else is needed depends on how it names them:

- **The user's or role's ARN:** that is enough. The caller needs no `sts:AssumeRole` allow of its own, though an explicit deny still blocks. For a role named this way, a permissions boundary or session policy without the allow blocks too.
- **The account:** this delegates to the account, so the identity also needs `sts:AssumeRole` in its own policy.

## Role or resource-based policy

When the resource supports a resource-based policy, you can instead name the outside principal on the resource. In a cross-account request both sides must still allow it: the caller's identity-based policy **and** the resource-based policy.

| | Assume a role in B | Resource policy in B |
| --- | --- | --- |
| Caller's permissions | Replaced by the role's | Kept |
| Works for | Anything the role allows | That one resource |
| Extra code | Call STS, use new credentials | None |

The difference matters when one operation touches both accounts, such as copying from a bucket in A to a bucket in B. With a resource policy the caller keeps its own access while reaching B. Under a role it has only what the role allows.

Neither method crosses partitions: an account in the standard `aws` partition cannot be granted access to one in `aws-cn`.

## Third parties and the external ID

Suppose you hire a monitoring vendor and create a role that trusts the vendor's account. The vendor serves many customers with the same code. Another customer who learns or guesses your role ARN, which is not a secret, could give it to the vendor as their own. The vendor would then assume **your** role on their behalf. This is the **confused deputy** problem: a trusted party is tricked into using its access for someone else.

The fix is an **external ID**. The vendor generates a unique value per customer, you require it in your trust policy, and the vendor always sends the value belonging to the customer it is working for.

```json
{
  "Version": "2012-10-17",
  "Statement": {
    "Effect": "Allow",
    "Principal": { "AWS": "999988887777" },
    "Action": "sts:AssumeRole",
    "Condition": { "StringEquals": { "sts:ExternalId": "c7f3a9d2" } }
  }
}
```

The attacker cannot change which ID the vendor sends for them. That is why the **vendor** must choose it: if customers picked their own, one could pick yours. The external ID is not a secret or a password; anyone who can view the role can read it. The console's Switch Role page cannot send one, so such a role is assumed through the CLI or API.

## Narrowing a session

`AssumeRole` accepts **session policies**: one inline JSON document in `Policy`, and up to 10 managed policies in `PolicyArns`. The session gets the **intersection** of the role's permissions and the session policies. A session policy can remove permissions, never add them. This lets one broad role hand out tighter credentials per tenant or per task without creating a role for each.

`AssumeRole` can also pass **session tags**, which become tags of the session's principal. A tag marked transitive carries on to later sessions in a role chain.

## Duration and role chaining

By default a role session lasts one hour. `DurationSeconds` can ask for 900 seconds (15 minutes) up to the role's **maximum session duration**, a setting between 1 and 12 hours. Asking for more than the setting fails.

**Role chaining** means using a role's credentials to assume another role. A chained session is limited to **one hour**, whatever the role's setting, and a longer `DurationSeconds` makes the call fail. A Lambda function, which already runs as its execution role, is chaining whenever it assumes another role. For longer work, assume the role again before expiry.

## Other STS operations and MFA

| Operation | Typical caller |
| --- | --- |
| `AssumeRole` | IAM user or role |
| `AssumeRoleWithWebIdentity` | Holder of an OIDC token |
| `AssumeRoleWithSAML` | Holder of a SAML assertion |
| `GetSessionToken` | IAM user or root, often with MFA |
| `GetFederationToken` | A custom identity broker |

The two `AssumeRoleWith...` calls need no AWS credentials, since the token or assertion proves identity. Federation is covered in its own topic. `GetSessionToken` returns temporary credentials for the **same identity**, without switching to a role. It and `GetFederationToken` can last from 15 minutes to 36 hours and default to 12 hours for an IAM user; a root user's `GetSessionToken` session is limited to one hour. With `GetFederationToken`, without a session policy the resulting session gets no permissions from the caller, only what resource-based policies grant it.

For **MFA**, you can require it in a role's trust policy. The caller must then provide MFA with `AssumeRole`; in an SDK or CLI profile, `mfa_serial` names the device. An IAM user can also pass the device identifier and current code to `GetSessionToken` and use the returned credentials for MFA-protected operations.

```bash
aws sts get-session-token \
  --serial-number arn:aws:iam::111122223333:mfa/ana-phone \
  --token-code 123456
```

STS has a global endpoint and Regional ones. A Regional endpoint can cut latency, and the credentials work in any Region either way.

## How the exam asks

- **"Cross-account access is denied."** Look for the missing half: the trust policy in the resource account, or `sts:AssumeRole` in the caller's account.
- **Sharing IAM user keys with another account or vendor.** Wrong when a role is available.
- **A vendor serving many customers.** External ID. MFA does not fit an unattended service.
- **"Caller must keep its own permissions."** Resource-based policy, not a role.
- **A 12-hour session fails from a role.** Chaining caps it at one hour; raising the role's maximum does not help.
- **Temporary keys rejected.** The session token is missing or the credentials expired.
- **A session policy used to add a permission.** It cannot.

## Recap

- STS returns key ID, secret, session token and expiry.
- Cross-account roles need trust on one side and `sts:AssumeRole` on the other.
- Assuming a role replaces permissions; a resource policy does not.
- External IDs, chosen by the third party, stop the confused deputy.
- Session policies only narrow.
- Chained sessions last at most one hour.

## Sources

- [Methods to assume a role](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_manage-assume.html)
- [Switch to an IAM role (AWS API)](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_switch-role-api.html)
- [Grant a user permissions to switch roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_permissions-to-switch.html)
- [Temporary security credentials in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html)
- [Use temporary credentials with AWS resources](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_use-resources.html)
- [Request temporary security credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_request.html)
- [Permissions for AssumeRole API operations](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_assumerole.html)
- [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html)
- [Cross account resource access in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies-cross-account-resource-access.html)
- [Access to AWS accounts owned by third parties](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html)
- [Troubleshoot IAM roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_roles.html)
- [How AWS enforcement code logic evaluates requests to allow or deny access](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html)
- [AWS JSON policy elements: Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)
- [IAM roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles.html)
