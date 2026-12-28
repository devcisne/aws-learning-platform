## Why structure matters

A line such as `payment failed for order 1234 after 3 tries` is easy for a person to read and awkward for a machine. To count failures per order, a query must pull the number out of the sentence, and the pattern breaks as soon as someone rewords the message.

**Structured logging** writes each event as data, normally one JSON object with named fields:

```json
{"level": "ERROR", "message": "payment failed", "orderId": "1234", "attempts": 3}
```

Now `orderId` and `attempts` are fields. CloudWatch Logs Insights discovers JSON fields automatically, and metric and subscription filters can test them by name. The message stays a fixed phrase that you can group by, while the values that vary go into their own fields.

A useful event usually says what happened, how severe it is, which request it belongs to, and which business object or user action it concerns. Leave out secrets and personal data: the secrets and sensitive data topic covers safe logging and masking.

One warning applies whatever the format. If you write input from a caller straight into a log, an attacker may be able to forge entries or hide activity (log injection). Validate input and encode output.

## Lambda's log format setting

Lambda has two kinds of log output. **System logs** are what Lambda itself writes about your function, such as the start and report records. **Application logs** are what your code writes. The function's log format, **Text** (the default) or **JSON**, applies to both. Lambda Managed Instances are the exception: they always use JSON.

```bash
aws lambda update-function-configuration \
  --function-name orders-api \
  --logging-config LogFormat=JSON
```

With JSON selected, application logs written through the runtime's supported logging tools become JSON objects with at least `timestamp`, `level`, `message` and `requestId`, with no code change. Supported methods include the standard `logging` library in Python and the `console` methods in Node.js (Java, .NET, Ruby and Rust have their own). Java names the ID `AWSrequestId`, so a filter on `requestId` misses Java logs. The setting only affects new events, and JSON output can be larger than the plain text it replaces.

### Python

```python
import logging

logger = logging.getLogger()

def lambda_handler(event, context):
    logger.info("order received", extra={"orderId": event["orderId"]})
```

The keys passed in `extra` become fields of the JSON object. Notice that the order ID is passed with the call instead of being stored in a module-level variable. An execution environment is reused across invocations, so values kept outside the handler can leak into the next request's logs.

`logger.exception` records at level `ERROR` and adds `errorType`, `errorMessage` and `stackTrace` as fields, so a stack trace stays inside one event. This sketch logs and re-raises, so the invocation still counts as failed:

```python
try:
    charge(order_id)  # your own function
except Exception:
    logger.exception("charge failed", extra={"orderId": order_id})
    raise
```

`print` is not a supported logging method: its output stays plain text even when the format is JSON.

### Node.js

```javascript
export const handler = async (event) => {
  console.log({ action: "order received", orderId: event.orderId });
};
```

Passing **one object** keeps it as nested JSON under `message`. Passing several arguments, such as a label and an object, turns `message` into a single string, which is much harder to query. Logging an error object together with a label, as in `console.error("charge failed", error)`, adds `errorType`, `errorMessage` and `stackTrace` as separate fields. Use the method that matches the severity: `console.log` records at `INFO` whatever it contains, so an application level of `WARN` or `ERROR` would drop a failure logged with it.

## Log levels

A level says how severe an event is. Filtering by level lets you write detailed `DEBUG` statements in the code and decide per environment which of them are stored, without redeploying code. Lambda can do the filtering, **but only when the log format is JSON**.

Application logs have six levels: `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR` and `FATAL`. Lambda sends the selected level and everything more severe. System logs have only three settings: `DEBUG`, `INFO` and `WARN`.

```bash
aws lambda update-function-configuration \
  --function-name orders-api \
  --logging-config LogFormat=JSON,ApplicationLogLevel=ERROR,SystemLogLevel=INFO
```

The defaults cause real confusion:

| Situation | What is sent |
| --- | --- |
| Python, Text format, nothing set | `WARN` and above |
| JSON format, no level chosen | `INFO` and above |
| Level set in code (`setLevel`) | The code's level wins |

So a Python function whose `logger.info` calls never show up is usually running with the default text format. And a level set in code beats the function configuration, which is why AWS recommends configuring it on the function when you use JSON.

The system level has a side effect worth knowing. The report record of a **successful** invocation is assigned `INFO`, while a failed one is `WARN`. Setting the system level to `WARN` therefore stops the report records of successful invocations, and any duration or memory analysis built on them loses its data.

If you write JSON yourself (with `print`, a custom runtime or another library), Lambda filters on your `level` key and also expects a `timestamp` in RFC 3339 format. A missing or invalid level or timestamp makes Lambda treat the line as `INFO`.

## Request IDs and correlation

One busy log group mixes many requests. The **request ID** ties together the lines of one invocation. The Node.js and Python runtime loggers include it automatically, in text as well as JSON. It matters even more where one environment serves several invocations at once, as on Lambda Managed Instances: their lines interleave in one stream, and only the ID separates them.

A request ID identifies one invocation of one function. A request that passes through several components needs a shared **correlation ID**: a value set at the entry point, passed along, and logged by every component. In a REST API, access logs can record `$context.requestId`, which the caller receives in the `x-amzn-RequestId` header. A caller can override that value with its own UUID, whereas `$context.extendedRequestId` is always generated by API Gateway. The access log format must include at least one of the two.

Following a request across services with timing information is the job of X-Ray tracing, which has its own topic.

## Powertools for AWS Lambda

**Powertools for AWS Lambda** is a toolkit whose Logger writes JSON and adds Lambda context for you: function name, memory size, ARN, request ID and whether this was a cold start. It can also copy a correlation ID out of the incoming event:

```python
from aws_lambda_powertools import Logger
from aws_lambda_powertools.logging import correlation_paths

logger = Logger(service="orders")

@logger.inject_lambda_context(
    correlation_id_path=correlation_paths.API_GATEWAY_REST
)
def lambda_handler(event, context):
    logger.info("order received")
    return {"statusCode": 200}
```

It can append your own keys to later events, log the incoming event when you ask it to (off by default), and print all logs for a sample of invocations, which gives you detail from some requests without storing it for every one.

Powertools output is already JSON, so Lambda does not encode it a second time, and it looks the same whether the function's format is Text or JSON. It is a library you add to the function, not a built-in of the runtime.

Custom metrics can also be written as log events in the embedded metric format; that belongs to the metrics topic. If a Node.js function already emits them, switching to JSON format may stop CloudWatch recognizing the metrics. Update the client libraries and test. Code that writes this format itself with `console.log` must write it straight to standard output, with `process.stdout.write`.

## How the exam asks

- *Logs must be searchable by fields, with no code change.* Set the function's log format to JSON. It works for supported logging methods, not `print`.
- *`INFO` messages are missing.* Python in text format defaults to `WARN`. Change the format and level, or check for `setLevel` in the code.
- *Reduce log volume in production without redeploying code.* JSON format with an application log level. A level alone on a text-format function does nothing.
- *Report records disappeared.* The system log level is `WARN`.
- *Trace one request through several components' logs.* A correlation ID in structured fields. A log stream name does not do this.
- Trap: choosing a log level in code for each environment. It overrides the configuration and ties the level to the deployment package.

## Recap

- Log JSON with stable messages and variable values as fields.
- JSON log format applies to system and application logs; `print` stays text.
- Level filtering needs JSON; a level set in code takes precedence.
- Request ID for one invocation, correlation ID across components.
- Powertools adds context, correlation IDs and sampling.

## Sources

- [Configuring JSON and plain text log formats](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-logformat.html)
- [Log-level filtering](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-log-level.html)
- [Log and monitor Python Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/python-logging.html)
- [Log and monitor Node.js Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-logging.html)
- [Sending Lambda function logs to CloudWatch Logs](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs.html)
- [Configuring CloudWatch log groups](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-loggroups.html)
- [Supported logs and discovered fields](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_AnalyzeLogData-discoverable-fields.html)
- [Access logging for REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-access-logging.html)
