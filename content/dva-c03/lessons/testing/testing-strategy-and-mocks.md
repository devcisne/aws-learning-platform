## Why serverless testing is different

In a serverless application, much of the behavior lives outside your code. A queue delivers messages, a role allows or refuses a call, a timeout cuts a function off, and a database rejects an item that is too large. A test that only runs your function on a laptop says nothing about any of these.

So you still write the familiar kinds of test, but you have to decide where each one runs.

| Test type | What it covers | Typical example |
|---|---|---|
| Unit | An isolated block of code | The delivery fee calculation |
| Integration | Two or more components together | A function processes a queue message |
| End-to-end | A whole application flow | An order travels through every service |

Integration tests usually run in the cloud, and end-to-end tests are a special kind of integration test. AWS guidance for Lambda is to **focus on integration tests**: deploy the application, exercise it, and check the behavior. A synthetic HTTP call to an API backed by a function and a table checks more than the code. It also checks that each service is configured to handle the request, including the IAM permissions between them.

What should the tests look at? Run unit tests on business logic. Check that integrated services are really invoked with the right input. Check that an event passes through every expected service. You do not need to test a managed service itself, only how your code and configuration work with it.

## Make the code easy to test

The cheapest improvement is structural: keep the handler a thin adapter and put the business logic in ordinary functions. The handler takes what it needs out of the event, validates it, and passes plain values on. The logic can then be tested with many inputs and no AWS setup.

```python
# pricing.py: no AWS imports, no event shapes
def delivery_fee(weight_kg, express):
    if weight_kg <= 0:
        raise ValueError("weight must be positive")
    fee = 5 + 2 * weight_kg
    return fee * 2 if express else fee
```

```python
# app.py: the adapter
import json
from pricing import delivery_fee

def lambda_handler(event, context):
    try:
        body = json.loads(event.get("body") or "{}")
        fee = delivery_fee(body["weightKg"], body.get("express", False))
    except (ValueError, KeyError, TypeError):
        return {"statusCode": 400, "body": json.dumps({"error": "invalid request"})}
    return {"statusCode": 200, "body": json.dumps({"fee": fee})}
```

A unit test calls `delivery_fee` directly. A smaller number of tests call the handler with sample events to check the translation in and out.

## Mocks, fakes and emulators

These three words are easy to blur.

- A **mock** is an object in your test code that simulates a service. It returns what you tell it to return, records how it was called, and contacts nothing.
- A **fake** is a mock that takes shortcuts, such as a data access object that keeps records in memory.
- An **emulator** is a separate running application that imitates a service's API. LocalStack is a common example.

Two situations are typical for mocks. The first is a dependency you do not control, such as a third-party API or a SaaS provider: you can test without access to it. The second is a failure that is hard to produce on demand, such as an outage or an exceeded quota.

```python
from unittest.mock import Mock

def checkout(provider, order):
    try:
        provider.charge(order["id"], order["total"], idempotency_key=order["id"])
    except TimeoutError:
        # The charge may or may not have happened. A retry with the same key
        # is safe only if the provider honors the key.
        return {"status": "retry-later"}
    return {"status": "charged"}

def test_provider_timeout():
    provider = Mock()
    provider.charge.side_effect = TimeoutError
    assert checkout(provider, {"id": "o-1", "total": 20}) == {"status": "retry-later"}
```

Passing the provider in as an argument is what makes this possible. The same idea applies to an AWS SDK client. Some frameworks are built for AWS SDKs, such as Moto for Python.

The limits follow from what a mock is. It contains your assumptions about the service, so it can be wrong or become stale when the API or its return values change. It cannot test IAM permissions, service configuration or quotas. A test can pretend that access was denied, but it cannot tell you whether access *will* be denied in the deployed account. Emulators share much of this: their features tend to lag behind the real services, and tests can pass locally and fail in the cloud because of security policies, configuration between services or Lambda quotas.

That gives the recommended division of labor:

- Use mocks for unit tests of complex logic, especially many input variations that do not change which services are called.
- Do not use mocks to prove that your service calls are implemented correctly. Make those calls in the cloud.
- Do not use mocks in end-to-end tests.
- Use emulators sparingly, for example when internet access is poor, and still test in the cloud afterwards.

Code that is covered by mocked unit tests should also be covered in the cloud.

## Cloud tests and where they run

Testing in the cloud gives the most accurate measure of quality, because it uses the real services, security policies, quotas and current APIs. Even a function that only calculates something benefits: its timeout and memory settings can make it fail, and permission to write logs cannot be faithfully mocked or emulated.

The costs are real. Deployments take longer than local runs, and resources may be billed. Tools that watch your files and update the cloud automatically, such as AWS SAM Accelerate and CDK watch mode, reduce the delay. A later lesson covers the SAM version.

Cloud tests also need **isolated environments**, so that one developer's data and events do not trigger or overwrite another's.

- The cleanest option is an AWS account for each developer.
- In a shared account, give each stack a unique name, for instance prefixed with the developer's ID or based on the code branch. Automated test runs should create uniquely named resources too.
- Expensive resources, such as a database, may be shared deliberately.
- Draw the boundary between pre-production and production at the **account** level. This keeps testing away from production quotas and customer data. Load testing also belongs away from the production stack.

In a continuous integration process, run the tests against resources provisioned in the cloud *before* promoting the code to the next environment. Pipelines, stages and aliases are covered in other topics.

## How the exam asks

The stem usually names what has to be verified, and that decides the technique.

- *"Verify the function has the permissions it needs"* or *"that the queue actually invokes it"*: deploy and test in the cloud. No mock or local run can show it.
- *"Test the error handling for an outage of a third-party API"*: a mock that returns or raises the failure.
- *"Unit test business logic quickly, without AWS resources"*: separate the logic from the handler and mock the dependencies.
- *"Developers' tests interfere with each other"*: isolated stacks or accounts.
- *"Test without affecting production quotas or data"*: a separate account.

The traps:

- Treating passing mocked tests as proof that the deployment works.
- Choosing an emulator when the question asks for the most accurate result.
- Trying to test a managed service's own behavior instead of your integration with it.
- Sharing one stack between developers to save money, then debugging each other's events.

## Recap

- Unit tests check isolated code; integration and end-to-end tests check services working together.
- Keep handlers thin so logic can be tested without AWS.
- Mocks live in the test code; emulators are separate applications.
- Neither proves IAM permissions, configuration or quotas. Cloud tests do.
- Isolate test environments, and separate production by account.

## Sources

- [How to test serverless functions and applications](https://docs.aws.amazon.com/lambda/latest/dg/testing-guide.html)
