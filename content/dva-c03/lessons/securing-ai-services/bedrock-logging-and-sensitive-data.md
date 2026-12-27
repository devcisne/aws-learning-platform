## Two kinds of record

You need to know who called a model, and sometimes what was said. These are different records with different risks, and Bedrock produces them separately.

| Record | Answers | Holds prompt text |
| --- | --- | --- |
| AWS CloudTrail | Who called what, when, from where | Not its purpose |
| Model invocation logging | What was sent and returned | Yes, in full |

The first is an audit trail. The second is a copy of the conversations, and needs protecting like any other store of customer data.

## CloudTrail

CloudTrail records Bedrock API calls, including who made them, the source IP address and the time. A typical `InvokeModel` entry names the principal and the model ID. API keys travel in a header and are not logged.

Which calls appear without extra setup depends on the event type:

- **Management events**, logged by default, include `InvokeModel`, `InvokeModelWithResponseStream`, `Converse` and `ConverseStream`, plus control plane operations such as changing a guardrail.
- **Data events**, *not* logged by default and charged extra, include agent invocations (`InvokeAgent` and `InvokeInlineAgent`), knowledge base `Retrieve` and `RetrieveAndGenerate`, flows, and `ApplyGuardrail`.

So if auditors need every guardrail evaluation or every agent call, you must configure a trail with advanced event selectors for the resource type, such as `AWS::Bedrock::Guardrail`, `AWS::Bedrock::AgentAlias` or, for inline agents, `AWS::Bedrock::InlineAgent`. Selecting the guardrail type also records evaluations made during model invocation, including the action taken and which kinds of filter matched.

```json
[
  {
    "Name": "Bedrock guardrail evaluations",
    "FieldSelectors": [
      { "Field": "eventCategory", "Equals": ["Data"] },
      { "Field": "resources.type", "Equals": ["AWS::Bedrock::Guardrail"] }
    ]
  }
]
```

Without a trail you can still browse recent management events in Event history; a trail delivers them to S3 for the long term.

One detail matters when counting: a streaming call produces a second event when the stream ends, with `eventType` `AwsServiceEvent`, carrying token counts. It is not another request. A trail that also records Bedrock data events receives a data event copy of each of these, too. To count invocations made with `Converse` or `InvokeModel`, take only `AwsApiCall` events in the management category.

Calls to the `bedrock-mantle` endpoint are recorded differently from those on `bedrock-runtime`.

## Model invocation logging

Invocation logging captures the full request, response and metadata. The essentials:

- It is **disabled by default**.
- It is configured **per account and Region**, and then covers all supported invocations there, not one application.
- It covers `Converse`, `ConverseStream`, `InvokeModel`, `InvokeModelWithResponseStream` and the OpenAI-compatible Responses and Chat Completions APIs, only through the `bedrock-runtime` endpoint.
- Destinations are **CloudWatch Logs, Amazon S3, or both**, in the same account and Region.

Each record includes the time, model ID, operation, token counts and `identity.arn`, the principal that made the call, alongside the input and output bodies. Bodies over 100 KB and binary data go to S3, so a CloudWatch setup that handles large content also needs an S3 location.

You manage it with `PutModelInvocationLoggingConfiguration`, which has a delivery switch for each data type. Text, image and embedding delivery are on if you omit them when creating; video and audio are off. A sketch showing only the switches:

```json
{
  "loggingConfig": {
    "textDataDeliveryEnabled": false,
    "imageDataDeliveryEnabled": false,
    "embeddingDataDeliveryEnabled": false,
    "videoDataDeliveryEnabled": false,
    "audioDataDeliveryEnabled": false
  }
}
```

Turning a data type off keeps that type of content out of the logs, so to store no content, every switch has to be off. Turning off text alone still delivers images and embeddings. When you update an existing configuration, a switch you omit keeps its current value.

### Reading the records

Every field in a record is filled in by Bedrock except one. `requestMetadata` is an optional set of key and value pairs that your code sends with a request, such as a team or environment name, so that you can filter and group later. It is logged like everything else, so put labels in it, not customer data.

Because `identity.arn` includes the role and session name, you can see which caller did what without adding anything to the application. In CloudWatch Logs Insights, this lists callers by the input tokens they used:

```
stats sum(input.inputTokenCount) as totalInput, count() as calls
  by identity.arn
| sort totalInput desc
```

This is useful when a key or role is suspected of being misused: a caller whose volume jumps stands out. Records delivered to S3 can be queried with services such as Amazon Athena instead.

The role and session name are only as informative as your role design. If many components share one role, the logs cannot separate them, which is one more reason to give each component its own.

### Letting Bedrock write

For CloudWatch Logs you create a role that Bedrock assumes, allowed `logs:CreateLogStream` and `logs:PutLogEvents` on the log group's stream. For S3 you add a bucket policy that lets `bedrock.amazonaws.com` put objects. Both should carry `aws:SourceAccount` and `aws:SourceArn` conditions, the confused deputy protection described in the first lesson. If the bucket uses SSE-KMS, the key policy must also allow Bedrock to call `kms:GenerateDataKey`.

## Where sensitive data leaks

Teams often add a guardrail that masks PII and assume the data is now protected everywhere. It is not.

**Invocation logs keep the original input.** The `input` field in CloudWatch Logs holds the unmodified request, whatever the guardrail did. A masked email is still there in clear text.

**Blocked content is logged too.** Content a guardrail blocked appears as plain text in invocation logs.

**The guardrail trace holds originals.** With tracing on, each finding's `match` field contains the detected value, and `modelOutput` can hold the response from before masking. An application that logs the whole response object writes the PII into its own logs.

The answer depends on what you need to keep:

| Need | Control |
| --- | --- |
| No conversation content stored | Leave logging off, or disable every data type |
| Log group kept, values hidden | CloudWatch Logs data protection |
| Application logs stay clean | Do not log traces, assessments or raw responses |

**CloudWatch Logs data protection** is what the Bedrock documentation points to for masking sensitive data in the log group. It works on the log group only. Objects delivered to S3, including the large bodies and binary data that a CloudWatch setup sends there, are not covered: restrict and encrypt that bucket, or do not deliver there. The sensitive data topic comes later.

The same care applies to `ApplyGuardrail`: its `assessments` contain the matched values even without tracing.

Beyond that, apply ordinary controls to the destinations: give few principals permission to read the log group or bucket, and encrypt them, with your own KMS key if you need control over it. Encryption protects stored bytes; anyone allowed to read the log still sees the text, so it does not replace masking or access control.

Do not confuse your logs with AWS's retention. The data retention mode from the privacy lesson is about what Bedrock itself keeps. Invocation logging is a separate setting that puts copies in your own account, so decide on each of them deliberately.

## How the exam asks

- *Record the prompts and responses of every model call.* Model invocation logging. Trap: CloudTrail, which is for who and when.
- *Find out who invoked a model, or who changed a guardrail.* CloudTrail.
- *No invocation logs appear.* Logging is off by default, or configured in another Region.
- *Agent invocations are missing from the trail.* They are data events; turn them on.
- *The guardrail masks PII but the logs still show it.* Expected: protect the log group with data protection, or stop delivering text.
- *Keep logs but stop developers reading PII.* Data protection and restricted read access. Trap: encryption alone, or changing the guardrail action.
- *PII appears in the application's own logs.* Stop logging the trace.

## Recap

- CloudTrail is the audit trail; invocation logging is the conversation record.
- `InvokeModel` and `Converse` are management events; agents, knowledge bases and `ApplyGuardrail` are data events.
- Invocation logging is off by default, per account and Region, to CloudWatch Logs or S3.
- Guardrail masking does not change the logged input or the trace.
- Protect logs with data protection, access control and encryption, and log no more than you need.

## Sources

- [Monitor model invocation using CloudWatch Logs and Amazon S3](https://docs.aws.amazon.com/bedrock/latest/userguide/model-invocation-logging.html)
- [Monitor Amazon Bedrock API calls using CloudTrail](https://docs.aws.amazon.com/bedrock/latest/userguide/logging-using-cloudtrail.html)
- [Add sensitive information filters](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-sensitive-filters.html)
- [Create your guardrail](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-components.html)
- [Include a guardrail with the Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-use-converse-api.html)
- [Amazon Bedrock API keys](https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys.html)
- [Data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)
