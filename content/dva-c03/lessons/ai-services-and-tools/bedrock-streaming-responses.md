## Why stream

A model writes its answer token by token. With `Converse` or `InvokeModel`, your code receives nothing until the last token is done, so a long answer means a long blank screen. With the streaming forms, you receive pieces as they are generated and can show them at once.

Streaming changes **when the first text arrives**. It does not make the model write faster, use fewer tokens or raise a quota. Choose it when a person is waiting and reading. For a background job that needs the complete result before doing anything, such as parsing JSON and saving it, it adds handling code for little benefit.

| You use | Streaming form | IAM action |
| --- | --- | --- |
| `Converse` | `ConverseStream` | `bedrock:InvokeModelWithResponseStream` |
| `InvokeModel` | `InvokeModelWithResponseStream` | `bedrock:InvokeModelWithResponseStream` |

Note the IAM column. A role that only allows `bedrock:InvokeModel` works for `Converse` and fails with `AccessDeniedException` when you switch to `ConverseStream`. Streaming is a different operation, not a flag on the old one.

Two more limits. Not every model supports streaming: `GetFoundationModel` returns `responseStreamingSupported` for a model. And the AWS CLI does not support streaming, so test it with an SDK.

Knowledge bases have their own streaming operation, `RetrieveAndGenerateStream` (see the retrieval lesson).

## The events of ConverseStream

The response holds a `stream` that you iterate. Events arrive in a fixed order:

1. `messageStart`: once, with the role.
2. For each content block: `contentBlockStart` (tool use only), then one or more `contentBlockDelta`, then `contentBlockStop`.
3. `messageStop`: once, with the `stopReason`.
4. `metadata`: once, with token `usage` and `metrics`.

A delta carries a fragment of one of three things: `text`, reasoning content, or the input of a tool call. Each delta has a `contentBlockIndex`, which tells you which block the fragment belongs to when a response has more than one.

The order explains two design points. You do not know **why** the model stopped until `messageStop`, and you do not know the **token count** until `metadata`. Anything that depends on either one, such as warning that the answer was cut off or recording usage per user, happens after the text has already been shown.

```python
import boto3

bedrock = boto3.client("bedrock-runtime")

class StreamInterrupted(Exception):
    pass

def stream_answer(model_id, messages, on_text):
    response = bedrock.converse_stream(
        modelId=model_id,
        messages=messages,
        inferenceConfig={"maxTokens": 1500},
    )
    parts = []
    stop_reason = usage = None
    for event in response["stream"]:
        if "contentBlockDelta" in event:
            text = event["contentBlockDelta"]["delta"].get("text")
            if text:  # a delta can instead carry reasoning or tool input
                parts.append(text)
                on_text(text)
        elif "messageStop" in event:
            stop_reason = event["messageStop"]["stopReason"]
        elif "metadata" in event:
            usage = event["metadata"]["usage"]
    if stop_reason is None:
        raise StreamInterrupted()
    return "".join(parts), stop_reason, usage
```

Reading `delta["text"]` directly, as short samples do, raises an error the first time a delta holds something else. The function also keeps the fragments, because your application still has to store the finished reply as the `assistant` turn of the history.

With `InvokeModelWithResponseStream` the events are different: each one holds a chunk of bytes in the model's own format, which you decode and parse. That is the same trade-off as in the non-streaming call.

## Failure in the middle

A streaming call can fail after you have already sent text to the user. A non-streaming call either returns a whole answer or an error; a stream has a third outcome, **part of an answer**. Design for it:

- Treat the response as complete only when `messageStop` arrives, and check its `stopReason`.
- Wrap the whole iteration in error handling, not only the call that opens the stream.
- On failure, tell the client that the answer is incomplete. You cannot take back what it has shown.
- Do not save the partial text into the history as if the model had finished.
- If you retry, start the answer again and replace the partial one on screen. A new call is a new generation, which may word things differently and uses tokens again. Appending it to the old fragment produces nonsense.

```python
def answer_turn(model_id, messages, client):
    try:
        text, stop_reason, _ = stream_answer(model_id, messages, client.send_text)
    except Exception:
        client.send_failed()  # the client marks or removes the partial answer
        raise
    if stop_reason != "end_turn":  # cut off, blocked or otherwise unfinished
        client.send_incomplete(stop_reason)
        return False
    messages.append({"role": "assistant", "content": [{"text": text}]})
    client.send_done()
    return True
```

Here `messages` ends with the new question. The caller stores the conversation only when the function returns `True`, so that a failed or cut-off answer does not leave a question without a reply in the history.

This sketch is for text-only answers. With reasoning models, the reasoning block has a signature that you must send back, with all previous messages unchanged, on the next request, so rebuilding the turn from text alone is not enough.

## Tools and guardrails while streaming

Tool input arrives as **partial JSON** across several deltas. Join the fragments of one block and parse only after its `contentBlockStop`; a fragment is not valid JSON.

Tool support and streaming support are separate properties of a model. Some models, including several Llama, Mistral Large and Writer Palmyra models, accept tools with `Converse` but reject them with `ConverseStream`, with a message that tool use is not supported in streaming mode. For those, call `Converse`.

With a guardrail, streaming raises a question: should text reach the user before it has been checked? The stream processing modes that answer it are covered in "Securing AI services".

## Delivering the stream to the user

Your backend receives the events; the browser does not call Bedrock. The path from backend to browser must be able to send a response in pieces. If any hop collects the whole response first, you have paid for streaming and the user still sees a blank screen. In the example above, `client.send_text` stands for whatever that path is.

## Long connections

Streams and large generations can keep a connection open for a long time, with quiet stretches. **NAT gateways, interface VPC endpoints and Network Load Balancers drop a TCP connection that has been idle for 350 seconds**, without telling the client. The symptom is a reset or timeout on a long request, or a very slow first call after a quiet period when the SDK reuses a dead pooled connection.

On hosts whose kernel you control (EC2, ECS, EKS), the fix needs both settings:

1. Turn on TCP keep-alive in the SDK client, which boto3 leaves off by default.
2. Lower the operating system's keep-alive time to well under 350 seconds. Linux defaults to two hours, so the SDK setting alone has no effect.

```python
from botocore.config import Config

config = Config(tcp_keepalive=True, read_timeout=600)  # pick a timeout for your model
bedrock = boto3.client("bedrock-runtime", config=config)
```

The operating system setting is `net.ipv4.tcp_keepalive_time`, for example 45 seconds. Where you set it depends on the platform, and it has to survive restarts and redeployments:

- **EC2:** a file in `/etc/sysctl.d/`.
- **ECS and EKS:** the `securityContext` of the task or pod, an init container, or a custom node AMI.

Set connection and read timeouts to fit the longest valid inference. A timeout that is too short abandons good requests, and the retry pays for the same work twice.

## How the exam asks

- *Users wait many seconds before seeing anything; improve perceived responsiveness.* `ConverseStream` or `InvokeModelWithResponseStream`. A faster tier or a lower `maxTokens` is not the same as showing text early.
- *Works with `Converse`, denied with `ConverseStream`.* Add `bedrock:InvokeModelWithResponseStream`.
- *Tools work until streaming is turned on.* The model supports tools only without streaming.
- *Where is the token usage in a stream?* In the `metadata` event at the end.
- *A stream broke halfway.* Do not treat the fragment as the answer.

## Recap

- Streaming is a separate operation with its own IAM action; it shows text sooner, nothing more.
- Order: start, content blocks, stop (with the reason), metadata (with usage).
- A response is complete only at `messageStop`; handle partial answers.
- Idle connections through NAT, interface endpoints or NLB need keep-alive at two levels.

## Sources

- [Inference using Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html)
- [Inference using Invoke API](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-api.html)
- [Invoke Amazon Nova with ConverseStream](https://docs.aws.amazon.com/bedrock/latest/userguide/bedrock-runtime_example_bedrock-runtime_ConverseStream_AmazonNovaText_section.html)
- [Client-side tool use](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use-client-side.html)
- [Troubleshooting Amazon Bedrock API error codes](https://docs.aws.amazon.com/bedrock/latest/userguide/troubleshooting-api-error-codes.html)
- [Inference endpoints](https://docs.aws.amazon.com/bedrock/latest/userguide/endpoints.html)
