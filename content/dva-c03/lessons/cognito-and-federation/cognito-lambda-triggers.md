## Your code inside the sign-in flow

A user pool can call Lambda functions at fixed points: before an account is created, after it is confirmed, before tokens are issued, and more. Cognito sends an **event**, waits, and reads what the function returns. This is how you change authentication behavior without running your own sign-in service.

| Trigger | Runs | Typical use |
| --- | --- | --- |
| Pre sign-up | Before a new user is created | Validate, deny, auto-confirm |
| Post confirmation | After a user confirms | Welcome message, create records |
| Pre authentication | Before sign-in is accepted | Custom allow or deny |
| Post authentication | After sign-in | Logging and analytics |
| Pre token generation | Before tokens are issued | Change claims and scopes |
| Migrate user | Unknown user signs in or resets password | Move users from an old directory |
| Custom message | Before a message is sent | Custom or localized text |

Three more families exist. **Custom authentication challenge** triggers (define, create and verify) build your own multi-step sign-in. **Custom sender** triggers send email or SMS through a third party. An **inbound federation** trigger transforms an external provider's attributes before the user is created or updated.

## The contract

Every event has common fields such as `triggerSource`, `userPoolId`, `userName`, `callerContext.clientId`, `request` and `response`. The function must **return the whole event**, with any changes written into `response`. Returning it unchanged means "continue as usual". Returning an error stops the operation, which is how you refuse a sign-up or a sign-in.

```python
def lambda_handler(event, context):
    email = event["request"]["userAttributes"].get("email", "").lower()
    if email.endswith("@blocked.example"):
        raise Exception("Sign-up is not available for this domain")
    return event
```

Error text is shown to the user by managed login and returned by the API, so write only what a user should see and log the details.

Behavior that the exam uses in troubleshooting scenarios:

- Cognito calls triggers **synchronously** (custom senders are the exception) and waits **5 seconds**. You cannot change this. A call that times out may be retried, so a slow cold path or a slow external system breaks sign-in.
- Cognito needs permission to invoke the function, in the function's **resource-based policy**, for the principal `cognito-idp.amazonaws.com`, ideally limited by `aws:SourceArn` to your pool. The console adds it; with infrastructure as code or the API you add it yourself.
- By default the latest version of the function runs. To pin a version, point the trigger at an **alias** ARN (set through the API, not the console).
- A change to trigger configuration can take up to 70 seconds to apply.

## Pre sign-up

The `triggerSource` tells you how the user is being created: `PreSignUp_SignUp` (self-service), `PreSignUp_AdminCreateUser`, or `PreSignUp_ExternalProvider` (first federated sign-in). The response can set `autoConfirmUser`, `autoVerifyEmail` and `autoVerifyPhone`. These are ignored for `AdminCreateUser`.

Extra data for your checks can arrive as `validationData` or `clientMetadata`, which are not saved as user attributes. Auto-verifying an email or phone number that is used as an alias can **move** that alias from an existing user to the new one, so auto-verify only what you have reason to trust.

## Post confirmation

It runs after a user confirms sign-up **and** after a confirmed password reset (`PostConfirmation_ConfirmForgotPassword`), and not for accounts an administrator creates. A function that creates a profile record must therefore check the source. It should also be **idempotent**, because a slow call may be retried. Check `triggerSource` for the first. For the second, use a conditional write, so that only one of two overlapping invocations creates the record:

```python
import os

import boto3
from botocore.exceptions import ClientError

table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])


def lambda_handler(event, context):
    if event["triggerSource"] != "PostConfirmation_ConfirmSignUp":
        return event
    user_id = event["request"]["userAttributes"]["sub"]
    try:
        table.put_item(
            Item={"userId": user_id, "credits": 10},
            ConditionExpression="attribute_not_exists(userId)",
        )
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
    return event
```

A read followed by a write would let both invocations see "no record" and both write. The function's execution role needs `dynamodb:PutItem` on the table.

## Pre token generation

This trigger rewrites what goes into the tokens: add, override or suppress claims, and change the groups or the IAM role claims. It also runs on token refresh. The **event version** decides what you can touch:

| Version | Can customize | Feature plan |
| --- | --- | --- |
| `V1_0` (default) | ID token | Any |
| `V2_0` | ID and access tokens, scopes | Essentials or Plus |
| `V3_0` | Also machine-to-machine tokens | Essentials or Plus |

To add a scope to the access token of a user who signs in through the SDK, you need `V2_0` or higher and `scopesToAdd`. A function written for one version returns the wrong shape for the other: version 1 responds in `claimsOverrideDetails`, later versions in `claimsAndScopeOverrideDetails`.

Some claims are protected: you cannot change `sub`, `iss`, `exp`, `token_use` and similar. The one change a `V1_0` function can make to the access token is a group override. If you return a `groupOverrideDetails` object, it replaces the group configuration, and an empty one removes the groups.

Typical uses are adding a tenant ID or other data from your own store to the token, so that APIs need no lookup on each request. Remember the 5-second limit when you do that.

## Migrate user

You are replacing an old user directory and do not want everyone to reset their password. This trigger runs when someone who is **not yet in the pool** signs in with a password or starts a forgotten-password flow. Your function checks the old system and returns the attributes; Cognito then creates the user.

- `userAttributes` is required in the response. Include every attribute the pool requires.
- `finalUserStatus: "CONFIRMED"` lets the user keep the current password. Otherwise the status is `RESET_REQUIRED`.
- `messageAction: "SUPPRESS"` skips the welcome message.

The two cases differ in what the function receives:

- **At sign-in** (`UserMigration_Authentication`) the function checks the password, so the app must use a flow that sends it: `USER_PASSWORD_AUTH`, `ADMIN_USER_PASSWORD_AUTH` or password-based `USER_AUTH`. With SRP (`USER_SRP_AUTH`) or passwordless sign-in, the trigger is not invoked.
- **At forgot-password** (`UserMigration_ForgotPassword`) no password is sent. The function only looks the user up, and must return a verified email address or phone number so that the reset code can be delivered.

## Federated users are different

For federated users, the first sign-in runs pre sign-up, post confirmation and pre token generation; later sign-ins run pre authentication, post authentication and pre token generation. An inbound federation trigger, if configured, also transforms the provider's attributes before the profile is created or updated. Migrate user, custom message, custom sender and custom challenge triggers never run for them. Managed login also does not support custom challenge authentication.

## How the exam asks about this

- *"Only company email addresses may register."* Pre sign-up.
- *"Create a database record when a user finishes registering."* Post confirmation.
- *"Add a tenant claim or a scope to tokens."* Pre token generation, with `V2_0` or higher for the access token.
- *"Move users gradually, keeping passwords."* Migrate user; migration at sign-in needs a password flow, not SRP.
- *"Sign-in fails intermittently after a trigger was added."* The function exceeds 5 seconds.
- *"Trigger deployed with a template never runs."* Missing resource-based permission.
- *"Welcome credit granted again after a password reset."* The function ignores `triggerSource`.

The traps: using post authentication to change tokens (that is pre token generation's job); expecting pre sign-up auto-confirm to affect admin-created users; and a trigger that does not return the event.

## Recap

- Triggers are synchronous, have 5 seconds and need permission to be invoked.
- Return the event; raise an error to block.
- Claims and scopes: pre token generation. Access token changes need `V2_0` or later.
- Migration at sign-in needs a flow that sends the password; forgot-password migration does not.
- Post confirmation: check the source and write idempotently.

## Sources

- [Customizing user pool workflows with Lambda triggers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-working-with-lambda-triggers.html)
- [Pre sign-up Lambda trigger](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-pre-sign-up.html)
- [Post confirmation Lambda trigger](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-post-confirmation.html)
- [Pre token generation Lambda trigger](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-pre-token-generation.html)
- [Migrate user Lambda trigger](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-migrate-user.html)
- [DynamoDB condition expressions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html)
