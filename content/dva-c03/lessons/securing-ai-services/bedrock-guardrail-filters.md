## What a guardrail is

IAM decides *who may call a model*. It says nothing about *what is in the call*. A permitted user can still ask for something your application should never answer, paste in a card number, or try to talk the model out of its instructions.

**Amazon Bedrock Guardrails** is the content control for that. A guardrail is a configured set of filters that evaluates user input and model responses. It is a separate resource with its own ID, so one definition can serve several models and applications, and an account can keep different guardrails for different use cases.

Guardrails do not evaluate a model's reasoning content blocks, so do not show or store those on the assumption that they were filtered.

A guardrail needs at least one filter and the messages to return when it blocks a prompt or a response. It does not apply to embedding, reranking or image generation models.

## The filters

Each filter solves a different problem. Exam questions are usually about picking the right one.

| Filter | Detects |
| --- | --- |
| Content filters | Harmful categories, and prompt attacks |
| Denied topics | Subjects that are off limits for this application |
| Word filters | Exact words and phrases |
| Sensitive information | PII and your own patterns |
| Contextual grounding | Answers not supported by the source or off the question |
| Automated Reasoning | Answers that break logical rules you define |

### Content filters

These cover predefined categories: **Hate, Insults, Sexual, Violence, Misconduct** and **Prompt Attack**. For each you choose a strength of none, low, medium or high, and for the harm categories you can set prompts and responses differently. Prompt Attack applies to prompts only. You decide only how strict to be, not what the categories mean. Content filters can screen images as well as text. A *Standard* tier extends detection to code, such as comments and variable names; it requires cross-Region inference for the guardrail.

Prompt attacks are covered in the next lesson, because they need extra setup to work properly.

### Denied topics

A denied topic is a subject you describe in your own words: a banking assistant that must not give investment advice, say. The guardrail judges meaning in context, so it catches phrasings you never listed. Each topic has:

- a **name**, a noun phrase such as *Investment Advice*;
- a **definition** of up to 200 characters that describes the subject;
- optional **sample phrases**, up to five.

Write the definition as a description, not a command ("questions or guidance about buying cryptocurrency", not "block crypto"), and do not define it as a negative ("everything except medical information"). Topics are not for catching a specific name or entity type; word filters and sensitive information filters do that.

### Word filters

These match custom words and phrases exactly, ignoring case, on whole words. Use them for competitor names or product code names. A ready-made profanity list is available. The trade-off is that they find only what you wrote down.

## Sensitive information filters

These find personal and secret data in prompts and responses. They read text only, unlike content filters, which can also screen images. Built-in types include names, addresses, email addresses, phone numbers, passwords, card numbers and CVVs, US Social Security and passport numbers, and AWS access and secret keys. For identifiers specific to your business, such as a booking ID, add a **custom regex**; lookarounds are not supported.

The built-in detection is **probabilistic** and uses context. It does better on full sentences than on isolated values, and it can miss things. Treat it as a strong layer, not a proof that no PII gets through.

For each type you choose what happens:

- **Block**: the whole prompt or response is replaced by your blocked message. Suits cases where the data should never appear, such as a public question-and-answer tool.
- **Mask** (`ANONYMIZE` in the API): only the value is replaced by its type, such as `{NAME}` or `{EMAIL}`, and processing continues. Suits summarizing a support transcript without the customer's details.
- **Detect** (`NONE`): nothing changes, but the finding is reported so your code can decide.

Input and output can have different actions. A sketch of the policy in a `CreateGuardrail` request:

```json
{
  "name": "support-guardrail",
  "blockedInputMessaging": "I can't help with that request.",
  "blockedOutputsMessaging": "I can't share that answer.",
  "sensitiveInformationPolicyConfig": {
    "piiEntitiesConfig": [
      { "type": "EMAIL", "action": "ANONYMIZE" },
      { "type": "AWS_SECRET_KEY", "action": "BLOCK" }
    ],
    "regexesConfig": [
      { "name": "booking-id", "pattern": "BK-[0-9]{8}", "action": "ANONYMIZE" }
    ]
  }
}
```

Masking changes what goes to the model and what comes back to your application. It does **not** clean your logs or the guardrail trace. That gap is covered in the logging lesson.

## Grounding and reasoning checks

Two filters are about accuracy rather than safety. **Contextual grounding checks** compare a response with a reference source and the user's question, and flag or block answers that add unsupported information or miss the question. This fits retrieval-augmented generation (RAG). With `Converse`, you mark the two inputs in `guardContent` blocks with the qualifiers `grounding_source` and `query`. A grounding or relevance score below the threshold you set counts as a detection. **Automated Reasoning checks** validate a response against logical rules you define, for example that an assistant only recommends products in stock.

## Versions

A new guardrail has a **working draft** that you edit and test. When it behaves, you create a numbered **version** and reference the ID and version at inference. This keeps the configuration you are still experimenting with, the draft, apart from the one your application names.

AWS also updates the models behind the filters automatically, without any action from you, so keep testing even a version you have not changed.

## What it costs

You pay for the policies you configure:

- If the **input** is blocked, you pay for the guardrail check and there is no model call.
- If the **response** is blocked, you pay for both checks **and** for the model inference that produced the discarded answer.
- If nothing is blocked, you pay for the checks and the inference.

This is why blocking early is cheaper than blocking late.

## Permissions

Managing guardrails uses actions such as `bedrock:CreateGuardrail`, `bedrock:CreateGuardrailVersion` and `bedrock:UpdateGuardrail`. *Using* one needs `bedrock:ApplyGuardrail` on the guardrail's ARN, together with the invoke permissions when a Bedrock model is involved. An application role needs the second set, not the first: code that applies a guardrail should not be able to weaken it.

CloudTrail records the management calls by default; `ApplyGuardrail` is a data event that you have to turn on. Amazon GuardDuty can flag suspicious activity such as a sign-in from a new location removing guardrails.

## How the exam asks

The stem describes unwanted content, and you choose the filter.

- *The assistant must not discuss a subject, however it is phrased.* Denied topic. Trap: a word filter, which only matches what is listed.
- *Never mention a competitor's name.* Word filter.
- *Hide customer emails in summaries but keep the summary.* Sensitive information filter set to mask. Block would reject the whole request.
- *Detect an internal account number format.* Custom regex.
- *A RAG answer must not invent facts.* Contextual grounding check, not a content filter.
- *Stop violent or hateful output.* Content filters, with the strength set for responses.
- *Guarantee that no PII ever gets through.* No filter promises that; detection is probabilistic.

## Recap

- A guardrail checks inputs and outputs; IAM controls who calls.
- Content filters for harm categories, denied topics for subjects, word filters for exact terms, sensitive information filters for PII and regex, grounding checks for unsupported answers.
- PII can be blocked, masked or only detected.
- Reference a numbered version in production.
- A blocked input avoids the inference charge; a blocked response does not.

## Sources

- [Amazon Bedrock Guardrails](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails.html)
- [How Amazon Bedrock Guardrails works](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-how.html)
- [Create your guardrail](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-components.html)
- [Content filters (text)](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-content-filters.html)
- [Add denied topics](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-denied-topics.html)
- [Add sensitive information filters](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-sensitive-filters.html)
- [Set up permissions to use Guardrails](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-permissions.html)
- [Include a guardrail with the Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-use-converse-api.html)
- [Use the ApplyGuardrail API](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-use-independent-api.html)
- [Monitor Amazon Bedrock API calls using CloudTrail](https://docs.aws.amazon.com/bedrock/latest/userguide/logging-using-cloudtrail.html)
