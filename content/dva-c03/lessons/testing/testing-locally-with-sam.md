## What `sam local` does

The AWS SAM CLI can run the functions in your template on your own machine. It builds or loads a function into a Docker container that uses the Lambda runtime environment, so Docker must be installed and running. Nothing has to be deployed.

| Command | What it gives you |
|---|---|
| `sam local generate-event` | A sample event from an AWS service |
| `sam local invoke` | One invocation of one function |
| `sam local start-api` | A local HTTP server for API testing |
| `sam local start-lambda` | A local Lambda endpoint for the CLI and SDKs |

Run these from the project root. The CLI looks for a template inside the `.aws-sam` folder first (the output of `sam build`) and only then in the current directory. This is a common source of confusion: **once you have built, edits to your source are not picked up until you run `sam build` again**.

One warning before the details. Local invocation runs code with access to your local environment. Code you did not write or review belongs in the Lambda service, which isolates it from your machine.

## Test events

A function's input is an event, a JSON document, and each service formats its events in its own way. Writing an S3 or API Gateway event by hand is error-prone. `generate-event` produces a sample with the same structure as the real one:

```bash
# Lists the event types available for a service
sam local generate-event s3

# Saves an S3 put event with your bucket and key
sam local generate-event s3 put --bucket amzn-s3-demo-bucket --key uploads/a.jpg > events/s3.json

# An HTTP API proxy event
sam local generate-event apigateway http-api-proxy > events/api.json
```

The values are placeholders. Change them with command options, or edit the saved file, so that they match your resources and the case you want to test. Keeping the files in the repository lets everyone, including automated tests, replay the same cases: the normal one, a missing field, a key with unusual characters.

For example, the `FeeFunction` from the previous lesson expects a `weightKg` field, which a generic sample does not have. Before using `events/api.json` with it, set the file's `body` to `"{\"weightKg\": 2}"` and check that `isBase64Encoded` is `false`. Otherwise the function answers 400.

A generated event is only an input. Nothing is uploaded to the bucket, so a function that then reads that object needs it to exist.

## Invoke one function

```bash
sam local invoke FeeFunction --event events/api.json

# Or pass the event on standard input
echo '{"message": "hi"}' | sam local invoke --event - FeeFunction
```

Give the function's **logical ID** from the template when there is more than one function. The function's result goes to `stdout` and the runtime output, including your log lines, goes to `stderr`. Scripts can therefore capture each separately:

```bash
sam local invoke FeeFunction -e events/api.json 1> result.json 2> run.log
```

## Environment variables and real services

A function often reads a table or bucket name from an environment variable that the template fills in. For a local run you can choose the value yourself: `--env-vars` overrides the template and accepts JSON or a `.env` file.

```json
{
  "Parameters": { "STAGE": "dev" },
  "getAllItemsFunction": { "SAMPLE_TABLE": "dev-demo-SampleTable" }
}
```

Entries under `Parameters` apply to every function. Entries under a function's name apply only to that function and take precedence over the global ones. A `.env` file can only set global values.

The example shows an important fact: **calls your function makes to other AWS services reach real AWS resources**. Pointing `SAMPLE_TABLE` at a development table in the cloud is a useful technique, and pointing it at a production table by mistake changes production data. Such calls can also cost money.

## A local API

```bash
sam local start-api
curl http://127.0.0.1:3000/hello
```

`start-api` serves the API routes from your template on `127.0.0.1`, port 3000 in the default setup, and runs the matching function for each request. Use it when you want to test the HTTP side (path, method, headers, body) without building events yourself.

- If there is no `.aws-sam` folder and the language is interpreted, code changes are picked up automatically. After `sam build`, or with a compiled language, rebuild and start again.
- A change to the **template** always needs a restart.
- By default a new container is created for each invocation. `--warm-containers eager` loads all containers at startup and keeps them; `lazy` creates each on first use and then keeps it.
- Lambda authorizers are invoked before the function, but the CLI does not guarantee that they behave exactly as deployed ones. Confirm important authorization behavior in the cloud.

## A local Lambda endpoint

`start-api` speaks HTTP like API Gateway. `start-lambda` instead imitates the **Lambda invoke API**, on port 3001, so the AWS CLI and SDKs can call your function by name. It suits automated tests that call Lambda through an SDK (tests that send HTTP requests can use `start-api`), because the same test can target the local endpoint or the deployed function by changing only configuration.

```bash
sam local start-lambda
```

```python
import json, os
import boto3
from botocore import UNSIGNED
from botocore.config import Config

# Set LAMBDA_ENDPOINT=http://127.0.0.1:3001 for a local run; leave unset for the cloud.
endpoint = os.environ.get("LAMBDA_ENDPOINT")
options = {"read_timeout": 60, "retries": {"max_attempts": 0}}  # one test call, one invocation
if endpoint:
    client = boto3.client("lambda", endpoint_url=endpoint, region_name="us-west-2",
                          use_ssl=False, verify=False,
                          config=Config(signature_version=UNSIGNED, **options))
else:
    client = boto3.client("lambda", config=Config(**options))

def test_fee():
    response = client.invoke(
        FunctionName=os.environ.get("FUNCTION_NAME", "FeeFunction"),
        Payload=json.dumps({"body": json.dumps({"weightKg": 2})}),
    )
    result = json.loads(response["Payload"].read())
    assert result["statusCode"] == 200
    assert json.loads(result["body"]) == {"fee": 9}
```

`FeeFunction` is the logical ID, which works locally. A deployed function's name can differ from its logical ID (SAM often generates one such as `sam-app-HelloWorldFunction-TZvxQRFNv0k4`), so set `FUNCTION_NAME` to the real name for cloud runs. Check the payload, not only the call: a synchronous invocation reports status 200 whenever Lambda could run the function, even if the function returned an error.

## Debugging, and where local testing stops

To step through code, start `invoke` or `start-api` with a debug port and attach a debugger, or use an AWS Toolkit in your IDE:

```bash
sam local invoke -d 5858 FeeFunction
```

With `start-api` there is one debug port, so you debug one function at a time, and you must call the API before the CLI binds the port for the debugger.

Local testing is good for function logic and event handling with a short feedback loop. It does **not** validate everything, such as the permissions between your resources in the cloud. It also does not show that a queue or bucket really triggers the function. For that, deploy and test, which is the next lesson.

## How the exam asks

- *"Test an S3-triggered function locally without uploading files"*: `generate-event s3 put`, then `local invoke --event`.
- *"Test API routes on the laptop with curl or a browser"*: `start-api`.
- *"Integration tests use the AWS SDK and must also run against the deployed function"*: `start-lambda` with a configurable endpoint.
- *"Use different table names locally without changing the template"*: `--env-vars`.
- *"Set a breakpoint"*: `-d` with a port, or an IDE toolkit.

The traps:

- Using `start-api` for SDK invocations, or `start-lambda` for browser requests.
- Forgetting `sam build` and testing old code.
- Assuming local runs cannot touch real data. They can.
- Treating a local success as proof that the IAM role and triggers are right.

## Recap

- Docker runs the function locally; no deployment is needed.
- `generate-event` for realistic input, `invoke` for one run, `start-api` for HTTP, `start-lambda` for SDK tests.
- `--env-vars` overrides variables; service calls still reach real AWS.
- Rebuild after changes when `.aws-sam` exists; restart after template changes.
- Permissions and triggers need a cloud test.

## Sources

- [Introduction to testing with the sam local command](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local.html)
- [Introduction to testing with sam local generate-event](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local-generate-event.html)
- [Introduction to testing with sam local invoke](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local-invoke.html)
- [Locally invoke Lambda functions](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-invoke.html)
- [Introduction to testing with sam local start-api](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local-start-api.html)
- [Introduction to testing with sam local start-lambda](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local-start-lambda.html)
- [Automate local integration tests with AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-automated-tests.html)
- [Locally debug functions with AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-debugging.html)
- [How to test serverless functions and applications](https://docs.aws.amazon.com/lambda/latest/dg/testing-guide.html)
- [Invoke a Lambda function synchronously](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html)
