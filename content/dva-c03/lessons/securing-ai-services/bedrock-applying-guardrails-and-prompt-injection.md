## Two ways to apply a guardrail

A guardrail does nothing until a request uses it.

**During inference.** `InvokeModel`, `Converse` and their streaming forms accept the guardrail's ID and version. Bedrock checks the input first; if that fails, you get the blocked message and the model's work is discarded. Otherwise it checks the response and may block or mask it.

**On its own.** The `ApplyGuardrail` API evaluates any text without calling a model. Use it to check a question *before* you spend time on retrieval, or to guard a model that does not run on Bedrock. It needs only `bedrock:ApplyGuardrail`, and you say whether the text is `INPUT` or `OUTPUT`.

Both report an intervention for masking as well as for blocking, so code must tell them apart:

```python
def was_blocked(node):
    if isinstance(node, dict):
        return node.get("action") == "BLOCKED" or any(map(was_blocked, node.values()))
    return isinstance(node, list) and any(map(was_blocked, node))

def screen(client, text):
    result = client.apply_guardrail(
        guardrailIdentifier=GUARDRAIL_ID,
        guardrailVersion=GUARDRAIL_VERSION,
        source="INPUT",
        content=[{"text": {"text": text}}],
    )
    if result["action"] == "NONE":
        return text
    if was_blocked(result["assessments"]):
        return None  # refuse; do not call the model
    return result["outputs"][0]["text"]  # the masked text
```

If the call itself fails, the exception propagates and the text is never forwarded. Do not catch it and continue with the raw input.

With `Converse`, you pass `guardrailConfig` (identifier, version and optionally `trace`). An intervention sets `stopReason` to `guardrail_intervened` for a block **and** for masking. A masked response is a real model answer with placeholders; a blocked one is your canned message. Only the trace says which: its entries read `ANONYMIZED` or `BLOCKED`. The trace also holds the original values, so treat it as sensitive and do not log it.

`ApplyGuardrail` responses are sensitive in the same way: the findings in `assessments` carry the matched values, so do not log `result` from the code above.

With streaming, `ConverseStream` can finish the assessment before returning chunks, or keep assessing in the background while it streams; `streamProcessingMode` chooses. In the background mode, text can reach the user before the guardrail has judged it, so use `sync` when nothing may be shown unchecked.

## Guarding only the user's part

A request often mixes your system prompt, retrieved documents, history and the new user message. Evaluating all of it costs more and can flag your own instructions. You can mark what to evaluate, and the mechanism depends on the API.

**Converse** uses `guardContent` blocks:

```json
[
  { "role": "user", "content": [
    { "text": "Answer using the policy excerpt above." },
    { "guardContent": { "text": { "text": "<the user's question>" } } }
  ] }
]
```

Once any `guardContent` block appears in the messages, only those blocks are evaluated there (word filters and some other policies can still behave differently, so test). A system prompt is assessed only if it is in a `guardContent` block itself.

**InvokeModel** uses XML **input tags** instead. A sketch of the relevant request body:

```python
suffix = secrets.token_hex(8)  # new for every request
tag = f"amazon-bedrock-guardrails-guardContent_{suffix}"
prompt = f"{instructions}\n<{tag}>\n{user_text}\n</{tag}>"
extra = {"amazon-bedrock-guardrailConfig": {"tagSuffix": suffix}}
# the InvokeModel call must also name the guardrail ID and version
```

The suffix must be alphanumeric, 1 to 20 characters. It should be unpredictable because a fixed tag lets a user type the closing tag and place text **outside** the guarded region. With no tags at all, the whole prompt is processed by the guardrail, except by the prompt attack filter.

## Prompt injection

**Prompt injection** is input that tries to override your instructions. Related attacks are **jailbreaks**, which try to get around the model's safety behavior, and **prompt leakage**, which tries to reveal the system prompt (detected in the Standard tier only). The guardrail's prompt attack filter targets all three.

The catch: an attack looks much like a system instruction ("you are now a chemistry expert…"). To judge the user's text without judging yours, the filter needs to know which is which. With `InvokeModel` and `InvokeModelWithResponseStream`, **without input tags, prompt attacks are not filtered.**

AWS describes injection as an application-level problem, like SQL injection: the service is secure, and defending your application is your job. So layer the defences:

- validate and sanitize user input before it reaches the model;
- avoid building prompts by careless string concatenation;
- give the application, and any tools, least privilege;
- test for injection, and keep SDKs current;
- use a guardrail, and state the assistant's scope clearly in the system prompt.

## Agents and tools

An agent turns a model's output into actions, which raises the stakes. The text that steers it need not come from the user. A retrieved document or an API response can carry instructions, and the agent may follow them.

Guardrails have a blind spot here. They **do not evaluate** tool results (`toolResult`), tool definitions (`toolSpec`) or the arguments the model generates for a tool call (`toolUse.input`). PII in those is neither blocked nor masked, and the prompt attack filter does not check tool results. Validate these in your own code: treat tool arguments as untrusted input before executing anything, and filter what a tool returns. `ApplyGuardrail` can check such text explicitly.

For Bedrock Agents you can associate a guardrail, and enable the **pre-processing prompt**, in which a model classifies whether user input is safe to process.

### Human approval

For actions with consequences, turn on **user confirmation** for that action in the action group. When the agent decides to call it, the `InvokeAgent` response carries a `returnControl` field with the invocation details and an `invocationId`, instead of just going ahead. Your application shows them to the user and calls `InvokeAgent` again. In `sessionState` it sends the same `invocationId` and, in `returnControlInvocationResults`, a `confirmationState` of `CONFIRM` or `DENY`. On `DENY`, the action does not run. This holds even if injected text persuaded the model to ask for the action.

## Making a guardrail mandatory

Passing a guardrail in code is voluntary. To require it, use the `bedrock:GuardrailIdentifier` condition key:

```json
{
  "Effect": "Deny",
  "Action": ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
  "Resource": "*",
  "Condition": {
    "ArnNotLike": {
      "bedrock:GuardrailIdentifier": "arn:aws:bedrock:us-east-1:111122223333:guardrail/<id>:*"
    }
  }
}
```

A request for these actions with no guardrail, or another one, is denied, whatever else allows it. The `Resource` is `*` on purpose: a deny limited to one Region's foundation models would leave other Regions and other kinds of model open to any other `Allow`. It covers only the actions listed, not batch jobs or inference on `bedrock-mantle`. This version accepts any numbered version; use `StringEquals`/`StringNotEquals` with `:1` to pin one. The role still needs an `Allow` for invocation and for `bedrock:ApplyGuardrail`.

Limits to know: a caller can use input tags to narrow what is checked in the **prompt** (the response is always checked); APIs such as `InvokeAgent` and `RetrieveAndGenerate` make model calls that may not carry the guardrail, so do not reuse such a role for them; and cross-account guardrail use works only within one organization.

Guardrails can also be **enforced** for a whole account or organization, so that they apply even when a request names none. Organization-level enforcement requires a resource-based policy on the guardrail, and one is recommended for account-level enforcement.

## How the exam asks

- *Check input without calling a model, or for a non-Bedrock model.* `ApplyGuardrail`.
- *Prompt attacks are not caught with `InvokeModel`.* Add input tags with a random suffix.
- *Only the latest user message should be evaluated with Converse.* `guardContent`, not XML tags.
- *Developers must not be able to skip the guardrail.* IAM deny on `bedrock:GuardrailIdentifier`. Trap: putting the ID in configuration.
- *A sensitive action needs approval.* User confirmation. Trap: "tell the model to ask first" in the prompt.
- *PII leaks through a tool call.* Guardrails do not inspect it; validate in code.

## Recap

- Apply a guardrail during inference, or alone with `ApplyGuardrail`.
- `guardrail_intervened` covers both masking and blocking.
- `guardContent` for Converse, random-suffix tags for `InvokeModel`.
- Tool results, definitions and arguments are not evaluated.
- Require approval with user confirmation and require guardrails with IAM.

## Sources

- [Use the ApplyGuardrail API](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-use-independent-api.html)
- [Include a guardrail with the Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-use-converse-api.html)
- [Apply tags to user input](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-tagging.html)
- [Detect prompt attacks](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-prompt-attack.html)
- [How Amazon Bedrock Guardrails works](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-how.html)
- [Content filters (text)](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-content-filters.html)
- [Add sensitive information filters](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-sensitive-filters.html)
- [Prompt injection security](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-injection.html)
- [Get user confirmation before invoking an action](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-userconfirmation.html)
- [Enforce specific guardrails during inference](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-permissions-id.html)
- [Set up permissions to use Guardrails](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-permissions.html)
- [How Amazon Bedrock works with IAM](https://docs.aws.amazon.com/bedrock/latest/userguide/security_iam_service-with-iam.html)
