## Bedrock is an API call

Amazon Bedrock is a fully managed service that gives your application access to foundation models from several companies. You do not provision servers for them. Your code sends a request to a regional endpoint with AWS credentials and gets generated output back.

Because it is an AWS API, the usual rules apply: the caller needs IAM permission, requests are subject to quotas, and calls can fail for reasons that are worth retrying and reasons that are not. Permissions, model access, private connectivity, guardrails and logging belong to the topic "Securing AI services". This topic is about writing the application.

## Endpoints and APIs

There are two inference endpoints. Use **`bedrock-runtime`** for most new applications. It is the one with the Bedrock-native operations, guardrails and cross-Region inference. The other, **`bedrock-mantle`**, is for things available only there, such as tools that run on the service side, background inference and Projects.

On `bedrock-runtime` you can call several API styles. The two native ones are the ones an AWS developer meets most:

| | `Converse` | `InvokeModel` |
| --- | --- | --- |
| Request body | One shape for all models that support messages | The model's own format |
| Best for | Conversations, switching models | Full control, embeddings, image generation |
| Streaming form | `ConverseStream` | `InvokeModelWithResponseStream` |

The endpoint also accepts OpenAI-compatible and Anthropic-native request formats, which helps when you bring existing code built on those libraries. The OpenAI-compatible ones are called on their own URL paths rather than through the AWS SDKs.

The difference in the table decides most scenarios. With `InvokeModel` you write the JSON the model expects, so changing models can mean changing the code that builds the request and reads the reply. With `Converse`, the messages, the common parameters and the response envelope stay the same, and you can often change only the model ID. Features still differ by model, for example whether it accepts images or tools.

Here is the native style. The `body` is a JSON string whose fields depend on the model (this is the Amazon Nova shape), and the reply is a stream of bytes that you read and parse:

```python
import json
import boto3

bedrock = boto3.client("bedrock-runtime")

response = bedrock.invoke_model(
    modelId="amazon.nova-lite-v1:0",
    body=json.dumps({
        "messages": [{"role": "user", "content": [{"text": "Say hello."}]}],
        "inferenceConfig": {"maxTokens": 100},
    }),
)
result = json.loads(response["body"].read())  # shape depends on the model
```

`InvokeModel` cannot carry documents in the request body; use `Converse` for those. It cannot generate video either: that is started with `StartAsyncInvoke` and the result is retrieved later.

## The model ID field

The `modelId` you pass is not always a plain model ID. It can also be the ID or ARN of:

- an **inference profile**, which can route requests across Regions or track cost (see the throttling lesson);
- a **prompt** stored in Prompt management;
- **Provisioned Throughput**, which is how you call a custom model.

Keeping the value in configuration, such as an environment variable, lets you change it without a code change. A prompt ARN is not a drop-in replacement, though: with a stored prompt, `Converse` does not accept `inferenceConfig`, `system`, `toolConfig` or `additionalModelRequestFields`, and any `messages` you send are appended after the prompt's own.

## A Converse request

The main fields are:

- `messages`: a list of turns, each with a `role` (`user` or `assistant`) and a list of content blocks (text, image, document, video, tool use or tool result);
- `system`: instructions or a persona that apply to the whole conversation;
- `inferenceConfig`: the parameters every model shares: `maxTokens`, `stopSequences`, `temperature` and `topP`;
- `additionalModelRequestFields`: parameters only your model has, such as `top_k` for Claude;
- `toolConfig` and `guardrailConfig`: tools and guardrails.

The response has a normalized shape: `output.message` (the reply, in the same form as your own messages), `stopReason`, `usage` (input, output and total tokens) and `metrics` (latency).

```python
import os
import boto3

bedrock = boto3.client("bedrock-runtime")   # create once and reuse
MODEL_ID = os.environ["MODEL_ID"]

class IncompleteAnswer(Exception):
    pass

def ask(history, question):
    """Return (answer, new_history). The history passed in is not modified."""
    messages = history + [{"role": "user", "content": [{"text": question}]}]
    response = bedrock.converse(
        modelId=MODEL_ID,
        system=[{"text": "You are a support assistant for an online shop."}],
        messages=messages,
        inferenceConfig={"maxTokens": 800, "temperature": 0.2},
    )
    if response["stopReason"] != "end_turn":
        raise IncompleteAnswer(response["stopReason"])
    reply = response["output"]["message"]
    answer = "".join(block.get("text", "") for block in reply["content"])
    return answer, messages + [reply]
```

## The model remembers nothing for you

`Converse` keeps no conversation for you: Bedrock uses the content you send to generate that one response and does not store it as history. A conversation exists only because your application sends the earlier turns again, with their roles, on each request. Leave them out and the model answers "what about the second one?" with no idea what the first was.

The exception to know is the OpenAI-compatible **Responses API**. It can hold the conversation on the service side: `store` defaults to `true`, and a later call continues from `previous_response_id`, in the same Region. That is convenient, and it also means Bedrock retains the content, which matters for data rules (see "Securing AI services").

This has three consequences for the design:

1. **You store the history.** Keep it in a database or another store keyed by conversation and user. Do not keep it in a module-level variable in Lambda: execution environments are reused and serve different users over time, and the next request may land in a different environment.
2. **The request grows.** Every turn adds input tokens, which cost money and count against your quota. Long conversations need trimming or summarizing. Prompt caching can reduce the cost and latency of a repeated prefix.
3. **Concurrent turns can collide.** Two requests for one conversation can both read the same history and the second write can erase the first. Write with a version condition, the optimistic locking pattern from the DynamoDB topic.

The function above returns a new history only on success, so a failed call does not leave a question without an answer in the stored conversation.

## Inference parameters

A model picks each next token from a probability distribution. The parameters shape that choice:

- **Temperature**: lower favours likely tokens and gives more predictable output; higher allows more variety.
- **Top P**: restricts the choice to the most likely tokens that add up to that share of probability.
- **Top K**: restricts it to the K most likely tokens. It is not one of the shared Converse fields.
- **Stop sequences**: generation ends when the model produces one.
- **Max tokens**: the upper limit on the generated response.

For data extraction or classification, use a low temperature. For brainstorming, raise it. Defaults and ranges depend on the model.

`maxTokens` deserves care. If you leave it out, Bedrock applies a default specific to the model, which for many models is well below what the model allows, so long answers are cut off. Set it too high and it eats your quota (the throttling lesson explains why). When the limit is reached, the call still succeeds and `stopReason` is `max_tokens`. Code that ignores `stopReason` treats half an answer, or half a JSON object, as a whole one.

## Images and documents

With `Converse` you can send files as content blocks next to your text. The SDK takes raw bytes and handles the base64 encoding.

- Images and documents are allowed only in `user` messages.
- A document needs a `format` and a text block in the same message. Its `name` can be read by the model as an instruction, so use a neutral one, not a user's file name. Only letters and digits, single spaces, hyphens, parentheses and square brackets are allowed, so `report.pdf` is rejected by that rule because of the dot.
- A request can include up to 5 documents, each up to 4.5 MB, with higher limits for PDFs on some models.
- Amazon Nova models can also read a file from an S3 URI; other models reject that and need the bytes.

Individual models add their own limits.

## How the exam asks

- *The team wants to compare or switch models with minimal code change.* `Converse`, not `InvokeModel` with a body per model.
- *The application must send a format or parameter that only one model has.* `additionalModelRequestFields` in Converse, or `InvokeModel` when you need the native body.
- *The chatbot forgets what was said.* The application must send the history. Raising temperature or `maxTokens` does nothing for memory.
- *Answers stop mid-sentence with no error.* Check for `stopReason` of `max_tokens` and set `maxTokens`.
- *Output must be consistent.* Lower the temperature.
- *A document must be sent with the question.* Use `Converse`; `InvokeModel` does not take documents in its body.

## Recap

- `bedrock-runtime` is the default endpoint; `Converse` gives one request shape, `InvokeModel` the model's own.
- The application owns the conversation history and sends it each time.
- Read `stopReason` before trusting the output.
- Set `maxTokens` deliberately; tune randomness with temperature and top P.

## Sources

- [Amazon Bedrock overview](https://docs.aws.amazon.com/bedrock/latest/userguide/what-is-bedrock.html)
- [Inference APIs](https://docs.aws.amazon.com/bedrock/latest/userguide/apis.html)
- [Inference endpoints](https://docs.aws.amazon.com/bedrock/latest/userguide/endpoints.html)
- [Inference using Invoke API](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-api.html)
- [Inference using Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html)
- [API restrictions](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-api-restrictions.html)
- [Inference parameters](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-parameters.html)
