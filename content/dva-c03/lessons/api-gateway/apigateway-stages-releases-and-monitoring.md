## Editing is not releasing

Changing a REST API in the console or CLI changes a draft. Clients see nothing until you **deploy**: you create a **deployment**, a snapshot of the API, and attach it to a **stage**, a named reference such as `dev`, `prod` or `v2`. Every change to routes, methods, integrations, authorizers or resource policies needs a new deployment. "I fixed the integration but the old behavior is still there" is nearly always a missing redeploy.

The stage name is part of the URL:

```
https://{api-id}.execute-api.{region}.amazonaws.com/{stage}/{path}
```

A **custom domain name** (such as `api.example.com`) replaces the default hostname, and you map a stage to a base path under it. Clients then use a stable address that does not reveal the API ID or stage, and one domain can front several APIs.

```bash
aws apigateway create-deployment --rest-api-id a1b2c3 --stage-name test
```

HTTP APIs can also deploy automatically. REST APIs cannot.

Each stage keeps its own settings: cache, throttling, logging, X-Ray tracing, a client certificate for the backend, an AWS WAF web ACL, stage variables and an attached canary. Stage-level settings can be overridden for individual methods. Stages are not API changes; still, after changing logging or tracing settings the console procedure tells you to redeploy so that they take effect.

## Promoting between environments

A common layout is one API with a `test` and a `prod` stage. After testing, you **promote** by redeploying that API to `prod`, or by changing a stage variable's value so that `prod` uses what `test` was using. Creating a new stage can also point at an existing deployment, so you can name exactly the snapshot that was tested.

## Stage variables

**Stage variables** are key-value pairs attached to a REST stage that act like environment variables for the API. They can be used in the integration settings and in mapping templates, and reach a proxy function in `event["stageVariables"]`. The usual purpose is one API definition pointing at different backends per stage:

- an HTTP endpoint: `http://${stageVariables.url}`;
- a Lambda function name that differs per stage;
- a value such as a table name passed to the backend through a mapping template.

A stage variable can also choose a Lambda **alias**: end the integration's function ARN with `:function:orders:${stageVariables.alias}`, and give each stage its own value, such as `test` or `prod`. Each alias needs its own invoke permission.

Rules that matter:

- They switch the *target*, not the *type*. One stage cannot use an HTTP proxy and another a Lambda proxy for the same method.
- They are **not for secrets** such as credentials. A Lambda authorizer can pass sensitive values to the integration instead.
- When a stage variable names the Lambda function, API Gateway **does not add the invoke permission for you**. You must add a resource-based policy statement to each function yourself, or the calls fail.

```bash
aws lambda add-permission \
  --function-name "arn:aws:lambda:us-east-2:123456789012:function:orders-prod" \
  --source-arn "arn:aws:execute-api:us-east-2:123456789012:a1b2c3/*/GET/orders" \
  --principal apigateway.amazonaws.com \
  --statement-id apigateway-access --action lambda:InvokeFunction
```

API stages also combine with Lambda's own release tools: see "Versions, aliases and weighted routing" for shifting traffic between function versions. An API Gateway canary, described next, shifts traffic between versions of the **API**.

## Canary releases

A **canary release** lets one stage serve two deployments. The stage holds the production release, and a canary attached to it receives a percentage of traffic (0.0 to 100.0), chosen at random. Nobody has to change URL, a small share keeps the damage of a bug small, and because the split is random no user is stuck with the new version for every request.

The canary settings are:

- the **deployment** the canary serves;
- **percentTraffic**;
- **stage variable overrides**, so canary requests can point at a different backend;
- **useStageCache**, whether canary requests use the stage cache.

The sequence is: create a canary on the stage, deploy the new API to the canary, watch it, then **promote** it to production or turn it off to roll back. While a canary is enabled, the stage cannot be given a different non-canary deployment: disable the canary first.

With logging on, canary requests are reported both to the stage's log group, which therefore mixes both releases, and to a canary-only group with `/Canary` appended (`API-Gateway-Execution-Logs/{api-id}/{stage}/Canary`). Access logs follow the same suffix. Only the `/Canary` group isolates the new version, so read it to judge that version without production traffic drowning it.

If caching is on and both releases run the **same** deployment, they share cache entries, so a cached response can come back to either. With different deployments they are cached separately.

HTTP APIs have no canary releases.

## Monitoring

API Gateway sends metrics to **CloudWatch** automatically, in one-minute periods. The basic ones are **Count** (requests), **4XXError** (client-side errors) and **5XXError** (server-side errors). Two latency metrics answer the first troubleshooting question, where the time goes:

- **IntegrationLatency**: how long the backend took to respond.
- **Latency**: the whole API call.

High `Latency` with a similar `IntegrationLatency` points at the backend. A large gap between them means the time is being spent outside the backend, in handling around the call. For cached APIs, **CacheHitCount** and **CacheMissCount** show whether the cache is helping.

**Detailed metrics**, enabled per stage or method, add method-level request counts, latencies and 4xx and 5xx errors. Method-level metrics are charged; API and stage-level ones are not.

## Logs

REST APIs have two independent kinds of logging:

| Kind | Answers | Format |
| --- | --- | --- |
| Execution logs | What did API Gateway do with this request? | Set by API Gateway |
| Access logs | Who called, and with what result? | You choose `$context` variables |

**Execution logs** record the processing steps, including errors and execution traces, and at a level you pick (errors only, or errors and information). For a JWT authorizer on a REST API they include why a token was rejected. **Data tracing** adds full request and response data: useful while debugging, but it can record sensitive data, so it is not recommended in production.

**Access logs** go to a CloudWatch log group you create, or to an Amazon Data Firehose stream whose name starts with `amazon-apigateway-`. HTTP APIs have access logs to CloudWatch Logs only: no execution logs and no X-Ray.

Before any REST API can write logs, the account needs a **CloudWatch log role**: an IAM role trusted by `apigateway.amazonaws.com`, with a policy such as `AmazonAPIGatewayPushToCloudWatchLogs`, whose ARN is set in the API Gateway account settings **once per Region**. Without it, turning on logging for a stage does not work.

**X-Ray tracing** can be enabled on a REST stage to follow a request through the services behind it. Tracing itself is a later topic.

## How the exam asks about this

- *The change does not appear for clients:* redeploy to the stage.
- *Same API definition, different backend per environment:* stage variables.
- *After using a stage variable for the function, calls fail:* add the Lambda permission yourself.
- *Try a new API version on a small share of real traffic, with easy rollback and no client changes:* canary on the stage.
- *Find whether the backend or API Gateway is slow:* compare `IntegrationLatency` with `Latency`.
- *Record caller IP and request ID in a chosen format:* access logs. *Follow how a request was processed:* execution logs.

The traps: confusing a new stage (a new URL) with a canary (the same URL); a Lambda alias weight, which splits function versions, when the change is in the API's own configuration; storing a password in a stage variable; and leaving data tracing on in production.

## Recap

- Deploy a snapshot to a stage; redeploy after every API change.
- Stage variables configure per stage, not secrets, not integration type; add Lambda permissions manually.
- Canary: random percentage on one stage, canary-only `/Canary` logs, promote or disable. REST only.
- `Latency` versus `IntegrationLatency`; cache hit and miss counts.
- Execution logs versus access logs; one CloudWatch role per account per Region.

## Sources

- [Deploy REST APIs in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/how-to-deploy-api.html)
- [Set up a stage for a REST API](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-stages.html)
- [Use stage variables](https://docs.aws.amazon.com/apigateway/latest/developerguide/stage-variables.html)
- [Set up an API Gateway canary release deployment](https://docs.aws.amazon.com/apigateway/latest/developerguide/canary-release.html)
- [Monitor REST API execution with Amazon CloudWatch metrics](https://docs.aws.amazon.com/apigateway/latest/developerguide/monitoring-cloudwatch.html)
- [Set up CloudWatch logging for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-logging.html)
- [Choose between REST APIs and HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html)
