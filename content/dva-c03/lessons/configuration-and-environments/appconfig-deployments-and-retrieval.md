## Releasing a configuration change

Saving a new version of a configuration changes nothing for your application. A **deployment** does. When you start one (`StartDeployment`), you name the application, the environment, the configuration profile, a **deployment strategy** and, optionally, which data version to send. AppConfig fetches the data, runs the validators, and then delivers it over time.

```bash
aws appconfig start-deployment \
  --application-id abc1234 \
  --environment-id env5678 \
  --configuration-profile-id prof901 \
  --configuration-version 4 \
  --deployment-strategy-id AppConfig.Linear20PercentEvery6Minutes
```

An environment runs **one deployment at a time**. Different environments can each have one running. If distribution fails, AppConfig rolls the configuration back.

If the data is a Secrets Manager secret, or an S3 object or `SecureString` parameter encrypted with a customer managed key, the deployment must also name a KMS key (`KmsKeyIdentifier`). It has to be a customer managed key, though not necessarily the one that encrypted the data. The caller then needs `kms:GenerateDataKey`, and clients that receive that configuration need `kms:Decrypt`.

## Deployment strategies

A strategy decides how fast a change spreads and how long it is watched. It has four settings.

| Setting | Meaning |
| --- | --- |
| Deployment type | Linear or exponential growth |
| Step percentage (growth factor) | Sets the size of the steps |
| Deployment time | Window over which the steps happen |
| Bake time | Monitoring after reaching 100% |

**Linear** adds the step percentage each time, in increments spread evenly over the deployment time: 20% steps over 10 hours means one step every 2 hours. In **Exponential**, the growth factor is the `G` in `G*(2^N)`, not an amount added per step: a factor of 2 reaches 2%, 4%, 8% of targets in total, and so on. Exponential starts small and speeds up: the first, riskiest steps expose few callers.

Deployment time is not a timeout. It is the window in which the rollout is spread. **Bake time** is the period after all targets have the change during which AppConfig still watches the alarms before it calls the deployment complete. Problems that take a while to show up are caught only if the bake time is long enough.

You can write your own strategy or use a predefined one.

| Predefined strategy | Behavior | Bake |
| --- | --- | --- |
| `AppConfig.Linear20PercentEvery6Minutes` | 20% every 6 minutes, 30 minutes | 30 min |
| `AppConfig.Canary10Percent20Minutes` | Exponential, 10% factor, 20 minutes | 10 min |
| `AppConfig.AllAtOnce` | Everything immediately | 10 min |
| `AppConfig.Linear50PercentEvery30Seconds` | Half every 30 seconds, 1 minute | 1 min |

The first two are the recommended ones for production. The last is meant for testing and demonstrations only.

By default a gradual rollout is about shares of callers. With AppConfig Agent 2.0.136060 or later, **entity-based** gradual deployments keep a user or segment on the same configuration version for the whole rollout, whichever compute resource serves the request.

## Rolling back

### Automatically, on an alarm

A deployment that fails validation or distribution is stopped or rolled back without any monitoring. A value that passes those checks and then harms the application is different: something has to watch. With CloudWatch, that needs two things set on the **environment**:

1. the ARNs of one or more CloudWatch alarms;
2. an IAM role that lets AppConfig call `cloudwatch:DescribeAlarms`.

If a monitored alarm goes into `ALARM` or `INSUFFICIENT_DATA` during the deployment, including the bake time, AppConfig returns the targets to the previous version. With no monitor at all (no alarm and no monitoring extension), a harmful but valid value is not rolled back: a gradual strategy only spreads it more slowly. An alarm whose actions have been disabled does not trigger a rollback.

Choose metrics that show user harm: API Gateway `5XXError` or `Latency`, Lambda `Errors` or `Throttles`. For third-party monitors such as Datadog or New Relic, an AppConfig **extension** can check them at each deployment tick.

### By hand

`StopDeployment` behaves differently depending on the state:

| Deployment state | Call | Result |
| --- | --- | --- |
| In progress | `StopDeployment` | `ROLLED_BACK` |
| Complete | `StopDeployment` | `BadRequestException` |
| Complete, within 72 hours | with `AllowRevert` | `REVERTED` |
| Complete, older | with `AllowRevert` | `BadRequestException` |

```bash
aws appconfig stop-deployment \
  --application-id abc1234 --environment-id env5678 \
  --deployment-number 2 --allow-revert
```

A revert also ignores alarm monitors, which in an emergency could otherwise block a fix from rolling forward. After 72 hours, start a new deployment with the old data.

## Reading configuration from your application

### AppConfig Agent

The recommended way to retrieve data is **AWS AppConfig Agent**, a process that runs beside your application. It calls AppConfig with an IAM principal, keeps the data in an in-memory cache, and polls in the background for changes. Your code makes an HTTP `GET` to `localhost` on port `2772` (the default, which you can change).

This buys three things:

- reads take milliseconds, because they come from the local cache;
- a network problem does not stop your application from reading what it already has;
- fewer calls to the service, which matters because **retrievals are billed**.

The first read is slower, since the data is not cached yet. The agent is also what evaluates multi-variant flag rules against the context your application sends.

### The Lambda extension

In Lambda, add the **AWS AppConfig Agent Lambda extension** as a **layer**. Your handler reads from `localhost:2772`. On each invocation the extension checks how long ago it fetched the data and, if that exceeds the **poll interval**, asks AppConfig for anything new and updates its cache.

Each execution environment has its **own cache**. Ten concurrent environments are ten caches, which may briefly hold different versions, and each cold start fetches again. How soon a change shows up depends on the deployment strategy and the poll interval together.

### Calling the data plane yourself

If the agent does not fit, call the data plane API directly. Variant rules are evaluated by the agent, so keep the agent for multi-variant flags. The calls are:

1. `StartConfigurationSession` with the application, environment and profile returns an initial token.
2. `GetLatestConfiguration` with that token returns the data, a `NextPollConfigurationToken` and `NextPollIntervalInSeconds`.
3. Every later call uses the newest token. A token lasts 24 hours at most; an expired one raises `BadRequestException`.

The data comes back **empty when nothing has changed**, so you must keep your last copy. Start a session once per client, not before every read. The older `GetConfiguration` operation is deprecated and does not support encrypted configurations.

```python
import json
import logging
import threading
import time

import boto3
from botocore.config import Config

# Fail fast: a request may be waiting for this call.
client = boto3.client(
    "appconfigdata",
    config=Config(connect_timeout=1, read_timeout=2, retries={"total_max_attempts": 1}),
)

class LiveConfig:
    def __init__(self, application, environment, profile, default):
        self._ids = dict(
            ApplicationIdentifier=application,
            EnvironmentIdentifier=environment,
            ConfigurationProfileIdentifier=profile,
        )
        self._value = default
        self._token = None
        self._next_poll = 0.0
        self._lock = threading.Lock()  # each token must be used by one call only

    def get(self):
        # One thread refreshes; the others return the cached value at once.
        if self._lock.acquire(blocking=False):
            try:
                if time.monotonic() >= self._next_poll:
                    self._refresh()
            except Exception:
                logging.exception("keeping the last good configuration")
                self._token = None  # a new session returns the full data again
                self._next_poll = time.monotonic() + 30
            finally:
                self._lock.release()
        return self._value

    def _refresh(self):
        if self._token is None:
            session = client.start_configuration_session(**self._ids)
            self._token = session["InitialConfigurationToken"]
        response = client.get_latest_configuration(ConfigurationToken=self._token)
        self._token = response["NextPollConfigurationToken"]
        self._next_poll = time.monotonic() + response["NextPollIntervalInSeconds"]
        body = response["Configuration"].read()
        if body:  # empty means unchanged
            self._value = json.loads(body)
```

The sketch assumes a JSON configuration. It keeps serving the last good value if the service cannot be reached, and uses the default until a first read succeeds. It is still weaker than the agent: here one request pays for each refresh, while the agent polls in the background. The agent also saves you this code, which is why it is usually the answer when a question asks for less code.

## How the exam asks

- *Release a change gradually and undo it automatically if errors rise.* A deployment strategy **and** a CloudWatch alarm on the environment.
- *Lambda function reads configuration with low latency and few API calls.* The AppConfig Agent extension layer.
- *Undo a change that finished deploying this morning.* `StopDeployment` with `AllowRevert`.
- *Apply a change to everyone at once during an incident.* `AppConfig.AllAtOnce`.
- **Trap:** expecting a long bake time to roll back without any alarm configured.
- **Trap:** calling `StartConfigurationSession` on every request, or reusing the initial token.
- **Trap:** treating an empty response as an empty configuration.
- **Trap:** expecting a deployed change to appear in Lambda instantly. The poll interval applies.

## Recap

- One deployment per environment at a time; strategy = type, step, deployment time, bake time.
- Rolling back a harmful but valid value takes a monitor: alarms and a role on the environment, or an extension.
- A finished deployment can be reverted for 72 hours, with `AllowRevert`.
- Prefer the agent: local cache on port 2772. Without it, start a session once and chain the tokens.

## Sources

- [Deploying a configuration](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-deploying.html)
- [Working with deployment strategies](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-deployment-strategy.html)
- [Using predefined deployment strategies](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-deployment-strategy-predefined.html)
- [Creating environments](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-environment.html)
- [Monitoring deployments for automatic rollback](https://docs.aws.amazon.com/appconfig/latest/userguide/monitoring-deployments.html)
- [Reverting a configuration](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-deploying-reverting.html)
- [What is AWS AppConfig Agent?](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-agent.html)
- [Using AWS AppConfig Agent with AWS Lambda](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-integration-lambda-extensions.html)
- [How the AWS AppConfig Agent Lambda extension works](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-integration-lambda-extensions-how-it-works.html)
- [Retrieving configuration data without AWS AppConfig Agent](https://docs.aws.amazon.com/appconfig/latest/userguide/about-data-plane.html)
