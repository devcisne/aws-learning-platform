## Name the principal first

Most permission problems are solved by the wrong edit because the wrong identity was assumed. Before touching a policy, write down three things: **who** made the request, **which action**, and **on which resource**.

The "who" is often not you:

| Failing step | Identity that needs permission |
| --- | --- |
| Your code in a function calls a service | The function's execution role |
| A developer runs a CLI command | The developer's user or role |
| A service invokes a function | Allowed by the function's resource-based policy |
| Another account invokes a function | Resource-based policy and the caller's own policy |
| CodeDeploy acts on your resources | The CodeDeploy service role |
| The CodeDeploy agent on an EC2 instance | The instance profile |

A function that works when you test it in the console and fails when a service triggers it is the typical mix-up: your own permission to invoke says nothing about the service's permission.

## Read the whole message

Many access denied messages have this shape:

```
User: arn:aws:sts::123456789012:assumed-role/orders-role/orders-fn
is not authorized to perform: dynamodb:PutItem
on resource: arn:aws:dynamodb:us-east-1:123456789012:table/Orders
because no identity-based policy allows the dynamodb:PutItem action
```

It names the principal, the action and the resource, and often ends with the reason. The wording of that ending tells you what kind of edit is needed:

- **"because no ... policy allows the action"** is an **implicit deny**. Nothing forbids it; nothing grants it either. Add an `Allow` in a policy of the named type.
- **"with an explicit deny in a ... policy"** is an **explicit deny**. A `Deny` statement matched. Adding an `Allow` anywhere changes nothing; the `Deny` has to be changed or must stop matching.

The policy type in the message says where to look: identity-based, resource-based, permissions boundary, session policy, service control policy, resource control policy, VPC endpoint policy or a role's trust policy. When the message includes a policy ARN, open that policy.

Three limits of the message:

- If several policy **types** deny the request, only one is named. After fixing it, a second message may appear.
- Not every service uses this format.
- With a VPC endpoint policy, a denial can be missing from CloudTrail when the endpoint's owner account differs from the caller's.

How AWS combines all these policies is taught in "How AWS evaluates a request", in the IAM policies topic.

## When the policy looks right

If an identity-based policy clearly allows the call, check what else can narrow it:

- **Conditions.** An `Allow` with a condition applies only when the request satisfies it. Condition key names are not case sensitive, so tag keys that differ only in case can deny unexpectedly.
- **Permissions boundary.** It caps what the identity-based policies can grant.
- **Session policy.** A role session or a federated session can be created with a policy that limits it. The session gets only what **both** the role and the session policy allow, so the role's policy may look complete while the session is not.
- **Another account.** Across accounts, the caller's identity-based policy and the resource-based policy must **both** allow the request. Within one account, either can be enough.
- **Organization and endpoint policies.** SCPs, RCPs and VPC endpoint policies can deny what your own policies allow.

## Invocation permissions

For `lambda:InvokeFunction` there are two directions.

A **user or role** that calls a function needs permission for the action; the error reads "is not authorized to perform: lambda:InvokeFunction". Within one account, its own policy or the function's resource-based policy can grant it. From another account, it needs **both**.

A **service** such as API Gateway or S3 needs a statement in the function's **resource-based policy**. The console usually adds it when you create the integration. The CLI, plain CloudFormation and SDKs do not do it for you (an AWS SAM `HttpApi` event does generate the permission), which is why an API built from a template can answer `500` while the same design built in the console works. For an HTTP API:

```bash
aws lambda add-permission \
  --function-name orders-fn \
  --statement-id apigateway-orders \
  --action lambda:InvokeFunction \
  --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:123456789012:a1b2c3/*/*/orders"
```

The source ARN names the API, stage and route that may invoke. A permission scoped to one stage or route does not cover another, so a new route or stage can fail while older ones work. The access log variable `$context.integrationErrorMessage` shows this cause in words.

## Permissions the function needs for itself

**No logs or traces.** A function needs permission in its execution role to send logs to CloudWatch Logs and traces to X-Ray. The managed policies `AWSLambdaBasicExecutionRole` and `AWSXRayDaemonWriteAccess` grant it. A function can run correctly and leave no trace of having run. After changing the role, make a small update to the function's code or configuration, which replaces running instances that still hold the old credentials. Logs can take several minutes to appear.

**Encrypted environment variables.** A `KMSDisabledException` means Lambda could not decrypt the variables: the KMS key is disabled, or the grant that lets Lambda use it was revoked. Changing the code or its role does not help while the key is disabled. If the grant is missing, switch the function to another key, then reassign your custom key to recreate the grant.

**Deployment hooks.** A CodeDeploy lifecycle hook function must report its result, so its execution role needs `codedeploy:PutLifecycleEventHookExecutionStatus`. Without it, or if the code never calls that API, the deployment waits, up to one hour, and then fails. The opposite direction also needs a grant: CodeDeploy's service role needs `lambda:InvokeFunction` on the hook.

## Credentials and signatures

Some rejections come before authorization: AWS cannot establish who you are. A policy edit will not help. DynamoDB's errors show the family:

| Exception | What is wrong |
| --- | --- |
| `UnrecognizedClientException` | Access key ID or token is invalid |
| `MissingAuthenticationTokenException` | No valid authorization header |
| `IncompleteSignatureException` | The signature is missing components |

With temporary credentials, also check that they have not **expired**, and that the service accepts temporary credentials. The SDKs sign requests for you, so signature errors are mostly seen in hand-built requests. A wrong clock is another cause: CodeDeploy rejects a request from an instance with "Signature expired", and the fix is the instance's time setting.

## 401 and 403 from API Gateway

The gateway response type tells the causes apart. A `401` (`UNAUTHORIZED`) means the authorizer could not authenticate the caller. For an HTTP API with a JWT authorizer, the `www-authenticate` header says why, for example that the token does not have a valid audience. The token's `aud` claim, or `client_id` when there is no `aud`, must match a configured audience.

A `403` covers several different problems. On a REST API, the response types include:

| Response type | Meaning |
| --- | --- |
| `ACCESS_DENIED` | Authorization failed, for example at an authorizer or scope check |
| `INVALID_API_KEY` | The method needs a valid key |
| `INVALID_SIGNATURE` | Bad AWS signature |
| `EXPIRED_TOKEN` | AWS authentication token expired |
| `MISSING_AUTHENTICATION_TOKEN` | No token, or no such method or path |
| `WAF_FILTERED` | AWS WAF blocked the request |

The fifth row is the one that misleads: a mistyped URL looks like a sign-in problem.

## How the exam asks

The stem quotes an error or describes what works and what does not.

- *"The message says explicit deny in a service control policy."* Change the SCP; more IAM permissions do nothing.
- *"Works from the console, fails when API Gateway calls it."* The resource-based policy.
- *"The function runs but writes no logs."* The execution role.
- *"The deployment hangs on a validation hook."* The hook never reports: missing permission or missing call.
- *"One team gets 403 only on a new path."* Check the method and path exist and are deployed before the credentials.

The traps:

- Attaching an `Allow` to override an explicit deny.
- Editing the developer's policy when the execution role made the call.
- Using the execution role to let a service invoke the function.
- Treating every `403` as a missing IAM permission.

## Recap

- Identify principal, action and resource.
- "No policy allows" needs an `Allow`; "explicit deny" needs the `Deny` removed or unmatched.
- Only one denying policy type is reported.
- Boundaries, session policies, conditions and organization policies can narrow an `Allow`.
- Services invoke functions through the resource-based policy.
- Invalid or expired credentials are not a policy problem.

## Sources

- [Troubleshoot access denied error messages](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_access-denied.html)
- [Troubleshoot invocation issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-invocation.html)
- [Troubleshoot execution issues in Lambda](https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-execution.html)
- [Troubleshooting HTTP API Lambda integrations](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-troubleshooting-lambda.html)
- [How AWS SAM works](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/what-is-sam-overview.html)
- [Troubleshooting HTTP API JWT authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-troubleshooting-jwt.html)
- [Gateway response types for API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/supported-gateway-response-types.html)
- [Error handling with DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html)
- [Troubleshoot Amazon ECS deployment issues](https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-ecs.html)
- [Troubleshoot EC2/On-Premises deployment issues](https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html)
- [Troubleshoot instance issues](https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-ec2-instances.html)
