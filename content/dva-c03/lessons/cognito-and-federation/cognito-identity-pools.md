## From a sign-in to AWS credentials

An **identity pool** gives an app temporary, limited AWS credentials, so that it can sign requests to AWS services itself. No long-term access keys are shipped in the app. Each user gets an **identity ID** in the pool, and the credentials are for an **IAM role** that you choose.

It accepts proof from several kinds of provider:

| Provider | What the app presents |
| --- | --- |
| Cognito user pool | ID token |
| OIDC provider | ID token |
| SAML 2.0 provider | SAML assertion |
| Social provider | Access token |

Note the first row: with a user pool, it is the **ID token** that goes to the identity pool.

Two other cases exist. **Guest access** gives credentials to people who have not signed in, with no token at all. **Developer-authenticated identities** cover your own sign-in system: your back end verifies the user, then calls `GetOpenIdTokenForDeveloperIdentity` with its own AWS credentials. Cognito trusts that call without checking anything further, so that operation stays on the server.

One person who signs in through several providers can have the logins linked to the same identity.

### What the credentials are for

With credentials in hand, the app uses the ordinary AWS SDK. Typical targets are reading assets from S3, reading and writing DynamoDB, connecting to a database that authorizes with IAM, and calling an API Gateway REST API or an AppSync API that uses IAM authorization. What the user may actually do is decided entirely by IAM: the identity pool chooses the role, and the role's policies (plus any session policies) set the limits.

Compare this with putting your own API in front of the data. A back end lets you apply business rules that IAM policies cannot express, and the client only needs user pool tokens. Direct access removes that layer, which is less to build and run, but every rule must then be expressible as a permission.

## Enhanced and basic flows

In the **enhanced** flow, the app makes two calls:

1. `GetId` returns the identity ID.
2. `GetCredentialsForIdentity` returns AWS credentials, valid for one hour.

The identity pool picks the role, which must be in the same AWS account as the pool. In the **basic** (classic) flow, the app calls `GetId`, then `GetOpenIdToken`, then `AssumeRoleWithWebIdentity` on AWS STS itself, naming the role. That allows a custom session duration and roles in other accounts, but it moves role selection into code the user can tamper with, and any role that trusts the pool is available. Basic flow also cannot be used when the pool has role mappings.

Choose the enhanced flow unless a question needs something only the basic flow does.

In JavaScript, the SDK credential provider does the exchange:

```javascript
import { fromCognitoIdentityPool } from "@aws-sdk/credential-providers";
import { S3Client } from "@aws-sdk/client-s3";

const region = "us-east-1";
const userPoolId = "us-east-1_EXAMPLE";
const credentials = fromCognitoIdentityPool({
  identityPoolId: "us-east-1:12345678-abcd-abcd-abcd-123456790ab",
  logins: { [`cognito-idp.${region}.amazonaws.com/${userPoolId}`]: idToken },
  clientConfig: { region },
});
const s3 = new S3Client({ region, credentials });
```

This is a sketch: `idToken` comes from your user pool sign-in. The key in `logins` names the provider. Leave `logins` out only for guests.

## Roles and their trust policy

An identity pool normally has a default **authenticated** role and a default **unauthenticated** (guest) role. Give guests less.

The role's trust policy lets the federated principal `cognito-identity.amazonaws.com` call `sts:AssumeRoleWithWebIdentity`, restricted by conditions:

```json
{
  "Effect": "Allow",
  "Principal": { "Federated": "cognito-identity.amazonaws.com" },
  "Action": "sts:AssumeRoleWithWebIdentity",
  "Condition": {
    "StringEquals": {
      "cognito-identity.amazonaws.com:aud": "us-east-1:12345678-abcd-abcd-abcd-123456790ab"
    },
    "ForAnyValue:StringLike": {
      "cognito-identity.amazonaws.com:amr": "authenticated"
    }
  }
}
```

The `aud` condition names your identity pool and is required: without it IAM refuses to save the policy. The `amr` condition separates signed-in users from guests. An `AccessDenied` on `AssumeRoleWithWebIdentity` usually means the trust policy does not match this pool or this kind of user.

## Choosing a role per user

Beyond the two defaults, a provider's signed-in users can be mapped to roles in two ways.

- **Rules.** Match a claim (`Equals`, `NotEqual`, `StartsWith` or `Contains`) to a role, for example `custom:department` equals `Sales`. Rules are evaluated in order and the first match wins.
- **Role from the token.** A user pool group can have an IAM role. The ID token then lists `cognito:roles` and, when one group clearly wins, `cognito:preferred_role`. The winner is the group with the **lowest precedence number**. The identity pool must be set to choose the role from the token; otherwise the group roles have no effect.

A user in several groups can also request one of their listed roles with the `CustomRoleArn` parameter. A role not in their list is denied.

When nothing matches or the choice is ambiguous, the **role resolution** setting applies: use the default authenticated role, or **deny**. The default role option hands credentials to anyone the provider authenticates, so deny when only specific users should get in.

Only map claims the user **cannot edit**. If users can write `custom:department` themselves, they can pick their own role; control attribute write permissions on the app client.

## Fine-grained access with one role

A thousand users do not need a thousand roles. IAM **policy variables** make one role mean something different for each identity:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::my-bucket/${cognito-identity.amazonaws.com:sub}/*"
    },
    {
      "Effect": "Allow",
      "Action": ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Query"],
      "Resource": "arn:aws:dynamodb:us-east-1:111122223333:table/Notes",
      "Condition": {
        "ForAllValues:StringEquals": {
          "dynamodb:LeadingKeys": ["${cognito-identity.amazonaws.com:sub}"]
        },
        "Null": { "dynamodb:LeadingKeys": "false" }
      }
    }
  ]
}
```

Keep the `Version` line: without `2012-10-17`, IAM reads a variable as literal text. The first statement limits each user to the S3 prefix named after their identity. The second limits them to DynamoDB items whose partition key is their identity ID.

The DynamoDB part needs care. A `ForAllValues` condition is **true when the key is absent** from the request, and `Scan` carries no leading key. Granting `Scan` or `dynamodb:*` with only that condition would expose every user's items. List the actions you need, leave `Scan` out, and add the `Null` check so that a request without a partition key value is not allowed.

The `sub` here is the **identity pool identity ID**, not the `sub` claim of the user pool token. Objects and keys must be named with the identity ID for these policies to match. That ID can change: when a login already belongs to another identity, the two are **merged** and one is disabled. Data stored under the old ID does not move by itself, so plan for it.

The other technique is **attributes for access control**: the identity pool turns claims into **session tags** (principal tags), such as `department=marketing`, and policies compare them with `aws:PrincipalTag`. It scales well when access follows user attributes.

## Guest limits

In the enhanced flow, Cognito adds **session policies** to guest credentials. A guest's effective permissions are the intersection of the role's policy and those session policies, so only a fixed list of services can ever be reached, whatever the role says. A guest getting `NotAuthorizedException` for a service the role allows is hitting this. Unauthenticated users have no stable account, so grant them as little as possible.

## How the exam asks about this

- *"Each user may access only their own folder."* One authenticated role with a `${cognito-identity.amazonaws.com:sub}` variable, not a role or bucket per user.
- *"Premium members get more access."* Group roles or role mapping rules in the identity pool.
- *"Everyone gets the default role despite group roles."* The pool is not set to choose the role from the token.
- *"Allow browsing before registration."* Guest access with a narrow unauthenticated role.
- *"Keep an existing custom authentication system."* Developer-authenticated identities.

The traps: putting access keys in the app; sending the access token of a user pool to the identity pool; using the user pool `sub` in policy variables; mapping a user-editable claim; and thinking the identity pool stores users.

## Recap

- Identity pool: proof of sign-in (or none) in, temporary role credentials out.
- Enhanced flow: `GetId`, `GetCredentialsForIdentity`.
- Trust policies need the pool's `aud`; `amr` separates guests.
- Roles come from defaults, rules or group roles in the ID token.
- Policy variables and session tags give per-user access with few roles.

## Sources

- [Amazon Cognito identity pools](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-identity.html)
- [Identity pools authentication flow](https://docs.aws.amazon.com/cognito/latest/developerguide/authentication-flow.html)
- [IAM roles](https://docs.aws.amazon.com/cognito/latest/developerguide/iam-roles.html)
- [Using role-based access control](https://docs.aws.amazon.com/cognito/latest/developerguide/role-based-access-control.html)
- [Accessing AWS services using an identity pool after sign-in](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-integrating-user-pools-with-identity-pools.html)
- [What is Amazon Cognito?](https://docs.aws.amazon.com/cognito/latest/developerguide/what-is-amazon-cognito.html)
- [IAM policy variables and tags](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_variables.html)
- [Using conditions in DynamoDB policies](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/specifying-conditions.html)
- [Adding groups to a user pool](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-user-groups.html)
