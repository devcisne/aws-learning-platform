## Configuration that changes faster than code

An application has values that differ from one environment to the next, and values that change while it runs: a log level, a throttling limit, an allow list, whether a new checkout page is visible. If these live in code, every change is a build and a deployment. If they live outside the code, you can change behavior without redeploying.

You have already met several places to put them. Lambda environment variables are part of a function version, API Gateway stage variables belong to a stage, and Parameter Store and Secrets Manager hold named values that code reads at run time. Those are covered in the topics on Lambda functions, API Gateway, and secrets and sensitive data.

**AWS AppConfig**, a capability of Systems Manager, answers a different question: how do you change a value in production *safely*? It treats a configuration change like a release. The new data is checked before it goes out, rolled out gradually, watched, and rolled back if something goes wrong. That is the reason to choose it over a plain store, where a new value is simply there for the next reader.

Typical uses are feature flags, allow and block lists, logging levels, service limits and throttling rules. It can also manage AI model settings and prompts, which have their own profile types that this lesson does not cover.

## The three building blocks

| Resource | What it is |
| --- | --- |
| Application | A namespace, like a folder, for one unit of code |
| Environment | A group of targets that receive configuration together |
| Configuration profile | Where the data is, and what type it is |

An **environment** is a logical deployment group: typically `Beta` and `Production`, but it can also be subcomponents such as `Web`, `Mobile` and `Back-end`. CloudWatch alarms are attached per environment, so production can be watched closely while a test environment is not.

One application therefore has one or more environments and one or more profiles. A deployment joins them: *this version of this profile, to this environment*. The same profile can be deployed to `Beta` first and to `Production` later.

```bash
aws appconfig create-application --name orders
aws appconfig create-environment --application-id abc1234 --name Production
```

The second command uses the ID that the first one returns.

## Profile types: feature flags and freeform

### Freeform configurations

A **freeform** profile holds data whose shape you define. The profile has a URI that points to the data, which can be in one of these places:

- the **AppConfig hosted configuration store**;
- Amazon S3;
- Parameter Store;
- Secrets Manager;
- a Systems Manager document;
- AWS CodePipeline.

The hosted store is the recommended choice, because it offers the most features. It accepts any file type through the API (YAML, JSON and text in the console). For Parameter Store, Secrets Manager and S3, you create the parameter, secret or object first, then point a profile at it.

This means AppConfig does not force you to move your data. If values already sit in Parameter Store or S3, a profile adds validation and controlled deployment on top of them.

### Feature flags

A **feature flag** profile is stored only in the hosted store, in a format that AppConfig understands. Each flag is enabled or disabled, and can carry **attributes**: extra values such as a discount percentage or a list of regions.

```json
{
  "allow_mobile_payments": { "enabled": false },
  "default_payments_per_region": { "enabled": true }
}
```

Attributes can be a string, number, boolean, string array or number array. You can constrain them so that a bad value cannot be deployed: a regular expression or a list of allowed values for strings, a minimum and maximum for numbers. Two details are easy to miss:

- `enabled` is reserved, so you cannot create an attribute with that name.
- The attributes of a flag are returned **only when the flag is enabled**. Code that reads an attribute of a disabled flag finds nothing there, so give it a default.

```python
checkout = flags.get("new_checkout", {})
if checkout.get("enabled"):
    page_size = checkout.get("page_size", 20)  # attributes exist only when enabled
```

Flags let you merge and deploy unfinished work while it stays hidden, and turn it on when it is ready. If it misbehaves, you turn the flag off, with no code rollback.

## Multi-variant flags

A basic flag returns the same data to every caller. A **multi-variant** flag has several **variants**, each a combination of status and attribute values, and returns one of them depending on who is asking.

- The application sends **context** with its retrieval request: keys and values such as a user ID, a country or a device type.
- Each variant other than the default has a **rule**, an expression evaluated against that context. The AppConfig Agent does the evaluation.
- One **default variant** is returned when no rule selects another. It must be **last** in the order and has no rule. Put it elsewhere and creating the flag fails with `BadRequestException`.

Two uses come from this:

- **User segmentation**: show an incentive to new customers and a different one to repeat customers.
- **Traffic splitting**: give a random but **consistent** slice of users the new variant, based on a context value such as the user ID. You can widen it in stages, for example 5%, 15%, 40%, 100%, and a given user keeps a consistent experience.

"Consistent" is the point. If 5% of *requests* saw a new page, one user could flip between old and new on every click. Splitting on a user ID avoids that. It also means the context has to be sent: without the user ID, the rule has nothing to work with.

To create one, you make the flag profile first and then edit a flag to add variants.

## Validators

A **validator** checks that configuration data is correct in syntax and in meaning before it is deployed. A profile can have up to two, and a validator must exist before the profile that uses it.

| Validator | Works with | Good for |
| --- | --- | --- |
| JSON Schema | Freeform | Allowed properties and types |
| Lambda function | Freeform and flags | Any rule you can code |

Feature flags are already checked against a JSON Schema by AppConfig. A schema you write inline uses JSON Schema version 4.x; if you need another version, use a Lambda validator. Configuration kept in an SSM document must have a schema. Parameter Store values need no validator, but a Lambda one is recommended.

A Lambda validator receives the content **base64-encoded**, with the application, profile and version IDs and the URI. It passes by returning and fails by **throwing**. Returning `False` or an error object does not reject anything.

```python
import base64
import json

def handler(event, context):
    config = json.loads(base64.b64decode(event["content"]))
    limit = config["maxRequestsPerSecond"]  # a missing key also raises
    if type(limit) is not int or not 1 <= limit <= 5000:
        raise ValueError(f"maxRequestsPerSecond out of range: {limit!r}")
```

Two requirements apply. The function needs a resource-based permission that lets `appconfig.amazonaws.com` invoke it. And it has **15 seconds**, including start-up, so keep slow lookups and heavy initialization out of it.

The validators run when a deployment is started. If they report an error, the deployment stops before anything changes on the targets, so the application keeps the configuration it had.

## How the exam asks

- *Turn a feature on or off without deploying code.* An AppConfig feature flag.
- *Show a feature to a chosen group, or to a stable percentage of users.* A multi-variant flag with rules, and context sent by the application.
- *Stop a bad value before it reaches the application.* A validator. A schema covers rules about the document itself; a check that needs code or another data source needs a Lambda function.
- *Values already in Parameter Store or S3, but changes must be controlled.* A freeform profile that points at them.
- **Trap:** a validator that returns a failure value instead of throwing. The data passes.
- **Trap:** reading attributes from a disabled flag. They are not delivered.
- **Trap:** expecting a validator to catch a value that is valid but harmful at run time. That is the job of alarms and rollback, in the next lesson.
- **Trap:** choosing AppConfig for a database password that must rotate. Rotation belongs to Secrets Manager.

## Recap

- Application is the namespace, environment is the target group, profile is the data and its type.
- Feature flags live in the hosted store; freeform data can also come from S3, Parameter Store, Secrets Manager, SSM documents or CodePipeline.
- Variants need rules, a default listed last, and context from the caller.
- Up to two validators: JSON Schema for freeform, Lambda for either. Lambda fails by throwing, within 15 seconds.

## Sources

- [What is AWS AppConfig?](https://docs.aws.amazon.com/appconfig/latest/userguide/what-is-appconfig.html)
- [Creating a namespace](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-namespace.html)
- [Creating environments](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-environment.html)
- [Creating a configuration profile in AWS AppConfig](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-configuration-profile.html)
- [Creating a feature flag configuration profile](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-configuration-and-profile-feature-flags.html)
- [Multi-variant feature flag concepts](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-multi-variant-feature-flags-concepts.html)
- [Creating a free form configuration profile](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-free-form-configurations-creating.html)
- [Understanding validators](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-configuration-and-profile-validators.html)
