## A mock API with API Gateway

The API Gateway topic introduced the **mock integration**: a REST API method answers from API Gateway itself, with no backend. For testing, the point is that you can stand in for a dependency that is unfinished, unavailable or too costly to call, and let other teams build and test against it.

The stand-in is useful only if it can misbehave on request. It works in two steps.

1. The **integration request** mapping template returns a status code. It can choose one from the incoming request.
2. API Gateway picks the **integration response** that matches that code, using its HTTP status regex, and builds the reply from that response's template.

```
{
  #if( $input.params('scenario') == "fail" )
    "statusCode": 500
  #else
    "statusCode": 200
  #end
}
```

Here the integration has a default response for success and a second response with the regex `5\d{2}`, linked to a 500 **method response**. A test that sends `?scenario=fail` receives the error body, so the client's error handling can be exercised on demand.

- The default integration response is the one with no status regex.
- Response headers need two settings: declare the header on the method response, then map a value to it in the integration response.
- Mock integrations exist on REST APIs, and are not meant for large response templates. Use a Lambda function for bulky or complex canned data.

For your application to use the stand-in, keep the dependency's base URL in configuration rather than in code, then point the test environment at the mock.

## Testing a method in the console

The API Gateway console has a **Test** tab for a REST API method. You supply query strings, headers and a body, and see the status, latency, response body, headers and simulated log entries. The CLI and SDKs offer the same through `test-invoke-method`.

One point is easy to get wrong: **the call is real**. Only the log entries are simulated. Testing a `DELETE` method that reaches a real backend deletes real data.

The log entries are valuable for mapping templates, because the status and body the client receives can differ from what the backend sent.

## Testing Step Functions states

A state machine has its own logic: which data each state receives, what it retries, and where errors go. The **TestState API** runs **one state** and reports the outcome, without creating or updating a state machine. You pass either a single state definition, or a whole definition plus `stateName`. The console has a Test state button for the basic case.

You can **mock** the service integration, so nothing is called. The caller always needs `states:TestState`. With a mock, the execution role becomes optional. Without one, you supply a role with the permissions the state needs, and the caller also needs `iam:PassRole` to pass it.

```bash
aws stepfunctions test-state \
  --definition '{"Type":"Task","Resource":"arn:aws:states:::lambda:invoke",
    "Parameters":{"FunctionName":"Charge","Payload.$":"$"},
    "Retry":[{"ErrorEquals":["Lambda.ServiceException"],"IntervalSeconds":2,"MaxAttempts":3,"BackoffRate":2.0}],
    "End":true}' \
  --input '{"orderId":"o-1"}' \
  --state-configuration '{"retrierRetryCount": 1}' \
  --mock '{"errorOutput":{"error":"Lambda.ServiceException","cause":"down"}}' \
  --inspection-level DEBUG
```

This asks what happens on a failure after one retry has already been made. The result status is `RETRIABLE`, with a backoff of 4 seconds (2 × 2.0). The possible statuses include `SUCCEEDED`, `FAILED`, `RETRIABLE` and `CAUGHT_ERROR`, and for a caught error the response names the `nextState`.

With a mocked error, the response also shows which handler applied: `retryIndex` and `retryBackoffIntervalSeconds` for a Retry rule, `catchIndex` for a Catch rule.

- A mock holds either a `result` or an `errorOutput`, never both.
- Mocked results are checked against the AWS API model. The default `fieldValidationMode` is `STRICT`; `PRESENT` checks only the fields you include, and `NONE` skips checking. Some integrations, including HTTP Task and API Gateway, are not validated.
- **Map**, **Parallel**, **Activity**, `.sync` and `.waitForTaskToken` states can only be tested with a mock. Testing a Map state checks its input and output processing, not the states inside its item processor.
- When you mock an error for a Map or Parallel state, also name the sub-state that threw it, with `errorCausedByState` in the state configuration.
- To see the secrets that an HTTP Task's connection adds, set `revealSecrets`. It works with `TRACE`, needs the `states:RevealSecrets` permission, and cannot be combined with a mock.
- Inspection levels: `INFO` (default) shows the output or error, `DEBUG` adds each input and output processing step, and `TRACE` shows the HTTP exchange of an HTTP Task only.
- Mocking is available through the CLI and SDKs; the console does not yet support it.

**Step Functions Local**, a downloadable version, can run whole state machines with mocked integrations from a configuration file. It is **unsupported** and lacks feature parity, and AWS points to TestState instead.

To test a deployed state machine end to end, start it with `sam remote invoke`, as in the previous lesson.

## Choosing where to put the stand-in

Three kinds of substitute appear in this topic, and they sit at different places.

| Substitute | Replaces | Use it to test |
|---|---|---|
| Mock object in code | A client your code calls | Your function's logic |
| API Gateway mock | A whole HTTP API | A client of that API |
| TestState mock | A state's integration result | Workflow logic |

The first runs inside the test process and needs nothing in AWS. The second is a real endpoint that other teams, other languages and deployed applications can call, because it looks like any other REST API. The third asks Step Functions itself to evaluate your retry, catch and data processing rules against a result that you invent.

None of them shows that the real dependency behaves as you assumed. A canned response stays the same after the partner changes their API, so keep at least some tests that reach the real service in a test environment.

## Automating tests and reading the results

Tests run by hand get skipped. In AWS CodeBuild, the buildspec runs them in the `build` or `post_build` commands and a `reports` section tells CodeBuild where the result files are. A build project's buildspec can configure one to five report groups.

```yaml
# Sketch, not a complete buildspec file: only the parts that concern reports.
# Assumes a Maven project with the JaCoCo plugin configured.
phases:
  build:
    commands:
      - mvn test jacoco:report
reports:
  unit-tests:
    files:
      - "target/surefire-reports/*.xml"
    file-format: "JUNITXML"
  coverage:
    files:
      - "target/site/jacoco/jacoco.xml"
    file-format: "JACOCOXML"
```

A **test report** holds the results of the test cases from one run. Accepted formats include JUnit XML, NUnit, TestNG, Cucumber JSON and Visual Studio TRX, so any framework that writes one of these works. CodeBuild creates the report group if you give a name (prefixed with the project name) or uses an existing one if you give its ARN.

A **code coverage report** shows how much of the code the tests reached. **Line coverage** is the share of lines covered. **Branch coverage** is the share of branches of `if` and `case` structures covered, so an `if` tested only when true shows a gap here even when line coverage looks complete. Accepted formats include Cobertura, JaCoCo, Clover and LCOV.

Reports expire 30 days after creation. To keep results longer, have the report group export the raw files to an S3 bucket; the CodeBuild service role needs permission to upload there. Trends across reports show how failure rates change between builds.

To debug a buildspec without pushing changes, the **CodeBuild agent** runs builds on your own machine with Docker. Pipelines that call CodeBuild are a later topic.

## How the exam asks

- *"Frontend team needs error responses from an API that does not exist yet, with no compute"*: REST API mock integration with a conditional request template.
- *"Test which Catch handles an error without calling the service"*: TestState with a mocked error.
- *"Show test results and coverage for each build"*: CodeBuild report groups.
- *"Keep test results for a year"*: export to S3.

The traps:

- Treating the console Test tab as a dry run.
- Choosing Step Functions Local where a supported tool is wanted.
- Expecting a mock integration on an HTTP API.
- Reading high line coverage as proof that every branch was tested.

## Recap

- A mock integration stands in for a dependency; a request template selects the scenario.
- Console method tests make real calls.
- TestState tests one state, with mocks for results and errors.
- CodeBuild reports cover test cases and coverage, and expire after 30 days unless exported.

## Sources

- [Mock integrations for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/how-to-mock-integration.html)
- [Enable mock integration using the API Gateway console](https://docs.aws.amazon.com/apigateway/latest/developerguide/how-to-mock-integration-console.html)
- [Use the console to test a REST API method](https://docs.aws.amazon.com/apigateway/latest/developerguide/how-to-test-method.html)
- [Testing and debugging state machines](https://docs.aws.amazon.com/step-functions/latest/dg/test-and-debug.html)
- [Testing state machines with TestState API](https://docs.aws.amazon.com/step-functions/latest/dg/test-state-isolation.html)
- [Testing with mocked service integrations](https://docs.aws.amazon.com/step-functions/latest/dg/sfn-local-test-sm-exec.html)
- [Test reports in AWS CodeBuild](https://docs.aws.amazon.com/codebuild/latest/userguide/test-reporting.html)
- [Create test reports](https://docs.aws.amazon.com/codebuild/latest/userguide/report-create.html)
- [Create code coverage reports](https://docs.aws.amazon.com/codebuild/latest/userguide/code-coverage-report.html)
- [Run builds locally with the CodeBuild agent](https://docs.aws.amazon.com/codebuild/latest/userguide/use-codebuild-agent.html)
