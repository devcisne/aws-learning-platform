## Do not fetch on every request

Calling the store for each request adds latency to each request, costs money for Secrets Manager API calls, and can run into request limits. The remedy is a **cache** in the application. The price of a cache is staleness: after a value changes, the application keeps the old one until the cache is refreshed. Choosing how long to cache is choosing between those two, and rotation makes the choice matter.

Parameter Store has a visible limit. By default, `GetParameter`, `GetParameters` and `GetParametersByPath` **share 40 transactions per second** for the whole account and Region. A sudden scale-out, with every new instance or Lambda environment reading at startup, shows up as `ThrottlingException` or `RateExceeded`. In order of effort:

1. Cache values.
2. Fetch several known names with one `GetParameters` call instead of many `GetParameter` calls, and read only what you need.
3. Turn on **higher throughput**, which raises the quota (to 10,000 per second for `GetParameter`) at a charge.

The throughput setting is separate from the parameter tier.

## The Lambda extension

The **AWS Parameters and Secrets Lambda Extension** is added to a function as a layer. It runs beside your code, fetches parameters and secrets, and caches them, so you need no caching code of your own. Your code asks it over HTTP on `localhost`, port 2773 by default, and proves it runs inside the environment by sending the function's session token in a header.

```python
import json
import urllib.request

import boto3

session = boto3.Session()

def lambda_handler(event, context):
    # Read the token from the credential chain: the AWS_SESSION_TOKEN variable
    # is not set in every initialization mode, such as SnapStart.
    token = session.get_credentials().get_frozen_credentials().token

    request = urllib.request.Request(
        "http://localhost:2773/systemsmanager/parameters/get"
        "?name=%2Forders%2Fprod%2Fapi-key&withDecryption=true",
        headers={"X-Aws-Parameters-Secrets-Token": token},
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        api_key = json.load(response)["Parameter"]["Value"]
    ...
```

The last lines are a sketch: use the key, and never log it. An error from the extension raises an exception, so the invocation fails visibly instead of continuing without a key.

What to know about it:

- It calls the store with the **function's execution role**, which needs `ssm:GetParameter` for parameters and `kms:Decrypt` for `SecureString` values, and read permission on any secret it fetches.
- Cached values live for 300 seconds by default, which is also the maximum. `SSM_PARAMETER_STORE_TTL` and `SECRETS_MANAGER_TTL` set shorter lifetimes, and 0 bypasses the cache.
- It does **not** notice a change before the TTL ends.
- Each execution environment has its own cache, so a hundred environments mean up to a hundred separate fetches.
- A function in a VPC still needs a path to the store, such as a VPC endpoint.
- It logs little by default. `PARAMETERS_SECRETS_EXTENSION_LOG_LEVEL` set to `DEBUG` shows the cache configuration while you set it up.

## Caching with an SDK library

Outside the extension, Secrets Manager has caching components for several languages. The Python one is `aws-secretsmanager-caching`:

```python
import botocore.session
from aws_secretsmanager_caching import SecretCache, SecretCacheConfig

client = botocore.session.get_session().create_client("secretsmanager")
cache = SecretCache(config=SecretCacheConfig(), client=client)

def lambda_handler(event, context):
    secret = cache.get_secret_string("orders/prod/db")
    ...
```

Create the cache outside the handler so warm invocations reuse it. By default it refreshes hourly and discards the least recently used entry when full, and the caller needs `secretsmanager:DescribeSecret` as well as `GetSecretValue`. It has no cache invalidation and is not security hardened.

## Surviving a rotation with a cache

Suppose a cached password stops working because it was rotated. Waiting for the TTL means minutes of failures. The fix is to treat an authentication error as a signal to fetch again, and to retry with backoff, because right after the database changes the new value may not yet be `AWSCURRENT`.

```python
import json
import random
import threading
import time

import boto3

client = boto3.client("secretsmanager")
_lock = threading.Lock()
_secret = None
_expires_at = 0.0

def get_secret(stale=None):
    """Return the cached secret. Pass `stale` if that value was just rejected."""
    global _secret, _expires_at
    with _lock:  # one thread refreshes; the others reuse its result
        if _secret is None or _secret is stale or time.monotonic() >= _expires_at:
            response = client.get_secret_value(SecretId="orders/prod/db")
            _secret = json.loads(response["SecretString"])
            _expires_at = time.monotonic() + 300
        return _secret

def connect_with_secret(connect, auth_error, attempts=4):
    secret = get_secret()
    for attempt in range(attempts):
        try:
            return connect(secret)
        except auth_error:
            if attempt == attempts - 1:
                raise
            time.sleep(random.uniform(0, 2 ** attempt))  # backoff with jitter
            secret = get_secret(stale=secret)
```

`connect` and `auth_error` stand for your database driver's connect call and its authentication exception. Retry only authentication errors here; retrying every error would call the store in a loop during an unrelated outage. The `stale` comparison stops many threads that failed on the same old value from each fetching it again. In a Lambda function, set the timeout high enough to include the waits, because the default of 3 seconds is not.

If the refresh itself fails, for example because the store is throttling or unreachable, the exception reaches the caller and the old entry stays as it was. That is deliberate: the code does not mark a value as fresh unless it has actually read it.

### Choosing a lifetime

Ask two questions. **How soon must a change be seen?** That caps the lifetime. **How many reads can you afford?** That sets a floor. A value that changes a few times a year can be cached for the full five minutes of the extension or the hour of the Python library. A value you expect to change often needs a shorter lifetime, and more calls are the price.

With rotation, the strategy matters as much as the lifetime. Under alternating users, the previously issued credential stays valid after a rotation, so a cache that refreshes well within the rotation interval is much less likely to see failures, though the retry is still worth keeping. Under single user, the old password stops working as soon as the database changes, however short the lifetime, so the retry is what saves you.

## Keeping secrets out of code and logs

Each place a secret is copied is another place it can leak.

- **Source code.** Amazon CodeGuru Reviewer has a secrets detector for hardcoded passwords and connection strings, and Amazon Q can scan a codebase for security problems. A secret that was committed should be rotated, not only deleted.
- **Environment variables.** Lambda encrypts them, but recommends Secrets Manager for database credentials. Put the **secret's name** in the variable, not its value. The variables themselves are covered in the Lambda functions topic.
- **The command line.** Shells can keep history and logs, so a secret typed into an AWS CLI command can outlive the command.
- **Logs.** Anything printed goes to CloudWatch Logs. Do not log events, connection strings or store responses that may hold secrets, and check debug statements in particular. Masking, in the next lesson, is a safety net, not permission to log.
- **Names and tags.** They are not encrypted.

Services that inject a parameter into an environment variable at startup, such as Amazon ECS, resolve it **once**: a running task must be replaced to see a new value.

## How the exam asks

- *Reduce latency and cost of repeated secret reads in Lambda, with little code.* The extension, or a caching library with the cache outside the handler.
- *`ThrottlingException` reading parameters during scale-out.* Cache first; higher throughput if more is still needed. Advanced tier does not help.
- *Authentication errors for a few minutes after each rotation.* A stale cache: refresh on auth failure and retry, shorten the TTL, or use alternating users.
- *A change to a parameter is not picked up.* The extension serves the cached value until the TTL expires.
- **Trap:** caching with no expiry in a global variable. Warm environments then keep an old password indefinitely.
- **Trap:** fetching the secret once at deployment and writing it into an environment variable. Rotation never reaches the function.

## Recap

- Cache outside the handler, with a TTL, and refresh when a credential is rejected.
- Extension: local HTTP, execution role, 300 seconds at most, per environment.
- Parameter Store's default read quota is 40 per second, shared.
- Store names in configuration, fetch values at run time, never log them.

## Sources

- [Using Parameter Store parameters in Lambda functions](https://docs.aws.amazon.com/systems-manager/latest/userguide/ps-integration-lambda-extensions.html)
- [Get secrets in AWS Lambda](https://docs.aws.amazon.com/secretsmanager/latest/userguide/retrieving-secrets_lambda.html)
- [Python with client-side caching](https://docs.aws.amazon.com/secretsmanager/latest/userguide/retrieving-secrets_cache-python.html)
- [Managing Parameter Store throughput](https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-throughput.html)
- [Lambda function rotation strategies](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-strategy.html)
- [Configure Lambda function timeout](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html)
- [Secrets Manager best practices](https://docs.aws.amazon.com/secretsmanager/latest/userguide/best-practices.html)
- [Lambda rotation functions](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_lambda-functions.html)
- [Securing Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars-encryption.html)
- [AWS Systems Manager Parameter Store](https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-parameter-store.html)
