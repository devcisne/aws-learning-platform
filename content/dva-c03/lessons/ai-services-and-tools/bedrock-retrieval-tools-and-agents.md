## Three things a model cannot do alone

A foundation model knows what it was trained on. It does not know your company's documents, it cannot look up today's order status, and it cannot change anything. Bedrock has a mechanism for each gap:

- **retrieval** puts relevant passages of your data into the prompt;
- **tools** let the model ask your code to fetch something or act;
- **agents** run the loop of reasoning, retrieving and acting for you.

## Retrieval with Knowledge Bases

**Retrieval Augmented Generation (RAG)** means finding relevant information first and giving it to the model with the question. Amazon Bedrock Knowledge Bases does the plumbing.

Before any question arrives, your documents are converted to text, split into **chunks**, turned into **embeddings** (vectors of numbers) and written to a vector index that remembers which document each came from. At question time the query is embedded the same way, the index returns the chunks closest in meaning, and they are added to the prompt.

Updating knowledge therefore means updating the data and the index built from it, not training the model again: a changed document can be retrieved only once the change has been ingested into the index. That is why retrieval, rather than customizing a model, is the usual answer for private or changing facts.

There are two kinds of knowledge base. A **managed** one handles ingestion, indexing and storage for you, and is what AWS recommends. A **customer-managed** one lets you run your own vector store, such as OpenSearch Serverless or Aurora, and control parsing and indexing, at the price of operating it.

One difference can decide a scenario. A managed knowledge base can filter by **document-level permissions** (access control lists) at retrieval time, so users get passages only from documents they may read. The Web Crawler connector is the exception. Customer-managed knowledge bases do not offer this.

## Two ways to query

| Operation | You get | Use when |
| --- | --- | --- |
| `Retrieve` | Matching chunks | Your code builds the prompt or filters results |
| `RetrieveAndGenerate` | An answer with citations | You want one call that does both |

`RetrieveAndGenerate` takes the question, a knowledge base ID and the model or inference profile to generate with. It returns the text and the source chunks behind parts of it, so the user can check them. It also returns a `sessionId`; send it back to continue the conversation with its context. `RetrieveAndGenerateStream` streams the answer.

`Retrieve` returns each chunk with its content, `metadata`, the `location` of the source document and a relevance `score`, and a `nextToken` when there are more. What happens next is up to you:

```python
import boto3

agent_runtime = boto3.client("bedrock-agent-runtime")

def public_passages(knowledge_base_id, question):
    response = agent_runtime.retrieve(
        knowledgeBaseId=knowledge_base_id,
        retrievalQuery={"text": question},
    )
    return [
        result["content"]["text"]
        for result in response["retrievalResults"]
        if "text" in result["content"]
        and result.get("metadata", {}).get("audience") == "public"
    ]
```

You then put those passages into a `Converse` request. Two cautions. A guardrail applied to a knowledge base query checks the input and the generated answer, **not the retrieved passages**. And if generation fails because the prompt is too long, retrieve fewer results, use smaller chunks or shorten the prompt template.

## Shaping what is retrieved

The quality of a RAG answer depends on which chunks reach the model. A query can carry retrieval settings, with no change to your data:

- **Number of results.** More chunks give the model more to work with, and make the prompt longer and more expensive.
- **Metadata filters.** Each document can have metadata, and a query can be restricted to chunks whose values match. Filtering in the query is different from filtering afterwards, as in the code above: afterwards, you may be left with few or no passages from the ones returned.
- **Reranking.** A reranking model reorders the chunks by relevance before they are used.

Managed knowledge bases always use hybrid search, which combines keyword and meaning-based matching. Knowledge bases built on multimodal embedding models can also be queried with an image.

## Tool use

With tool use you describe functions to the model: a name, a description and a JSON schema for the input. The model never runs anything in this mode. It replies that it wants a tool called with certain arguments; **your code runs it** and sends back the result.

With `Converse`, one round goes like this:

1. Send the messages with `toolConfig`.
2. The response has `stopReason` of `tool_use` and one or more `toolUse` blocks, each with a `toolUseId`, `name` and `input`.
3. Run the tools.
4. Append the model's message, then a `user` message with a `toolResult` block for each call, echoing its `toolUseId`.
5. Call again. The model writes its answer, or asks for another tool.

```python
import boto3

bedrock = boto3.client("bedrock-runtime")

def run_tool(call, user_id):
    try:
        if call["name"] != "order_status":
            raise ValueError("unknown tool")
        # Your function: returns a dict, and raises KeyError unless
        # this order exists AND belongs to this user.
        output = get_order_status(user_id, call["input"]["orderId"])
        return {"toolResult": {"toolUseId": call["toolUseId"],
                               "content": [{"json": output}]}}
    except (KeyError, ValueError):
        return {"toolResult": {"toolUseId": call["toolUseId"],
                               "content": [{"text": "order not available"}],
                               "status": "error"}}

def converse_with_tools(model_id, messages, tool_config, user_id, max_rounds=5):
    messages = list(messages)
    for round_number in range(1, max_rounds + 1):
        response = bedrock.converse(
            modelId=model_id, messages=messages, toolConfig=tool_config)
        reply = response["output"]["message"]
        messages.append(reply)
        if response["stopReason"] != "tool_use":
            return response["stopReason"], messages
        if round_number == max_rounds:
            break  # do not act if the result can no longer be sent back
        results = [run_tool(b["toolUse"], user_id)
                   for b in reply["content"] if "toolUse" in b]
        messages.append({"role": "user", "content": results})
    raise RuntimeError("too many tool rounds")
```

The loop handles several calls in one reply and has a limit, so a model that keeps asking cannot run up cost forever. It stops **before** running the last round's tools, so an action is not performed with no model call left to report it. Returning an error result lets the model explain or try again.

Treat the arguments as untrusted input. `user_id` comes from your application's authentication, never from the model, and the lookup checks ownership: otherwise any order number the model produces would be returned. If a tool has side effects, make it idempotent on a business key. The `toolUseId` will not do: it identifies one request so that its result can be matched. For tools you define, Bedrock generates it randomly (some models pass through their own), so do not expect a repeated conversation to produce the same one.

`toolChoice` controls whether a tool must be requested. `auto`, the default, lets the model decide. `any` and `tool` force a request, but only some models support them; others fail with `ValidationException`.

There is also **server-side tool use**, where Bedrock itself invokes a Lambda function or AgentCore Gateway that you registered. It is available through the Responses API on `bedrock-mantle`, not through `Converse`.

## Agents

An agent does the looping itself. You give it a foundation model, instructions, and at least one of:

- **action groups**: what it may do, described by an OpenAPI or function schema and usually carried out by a Lambda function;
- **knowledge bases** to look things up in.

Your application calls `InvokeAgent`. The agent pre-processes the input, then **orchestrates**: it reasons about the next step, calls an action or queries a knowledge base, observes the result and repeats until it can answer or must ask the user for a missing detail. A post-processing step can format the answer and is off by default. Instead of calling Lambda, an action group can **return control**, handing the parameters to your application to execute. A **trace** shows the reasoning, actions and observations at each step. You deploy by pointing an alias at a version.

Availability matters here. **Amazon Bedrock Agents is now called Agents Classic and no longer accepts new sign-ups.** Existing users can continue. For new work AWS points to agents defined in code with the Strands Agents SDK, run with Amazon Bedrock AgentCore, which this topic does not cover. Securing agent actions, including user confirmation, is in "Securing AI services".

## How the exam asks

- *Answer from internal documents that change often, with the least work.* A knowledge base; `RetrieveAndGenerate` when citations and one call are wanted. Retraining is the trap.
- *The application must inspect or filter passages before the model sees them.* `Retrieve`, then your own `Converse` call.
- *The model must use live data from your API.* Tool use. A knowledge base searches ingested content, it does not call your API.
- *The response has `stopReason` `tool_use`.* Your code must run the tool and return a `toolResult`; nothing has happened yet.
- *The service should plan several steps itself.* An agent. Existing users can use Agents Classic; new work means a code-defined agent on AgentCore.

## Recap

- Retrieval adds knowledge; tools add live data and actions; agents orchestrate both.
- `Retrieve` returns chunks, `RetrieveAndGenerate` returns a cited answer.
- In client-side tool use your code executes, validates and bounds the loop.
- Agents Classic is closed to new customers.

## Sources

- [Knowledge Bases](https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base.html)
- [How knowledge bases work](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-how-it-works.html)
- [Query a knowledge base and retrieve data](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-test-retrieve.html)
- [Query a knowledge base and generate responses](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-test-retrieve-generate.html)
- [Tool use](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use.html)
- [Client-side tool use](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use-client-side.html)
- [Inference endpoints](https://docs.aws.amazon.com/bedrock/latest/userguide/endpoints.html)
- [Agents: Automate tasks](https://docs.aws.amazon.com/bedrock/latest/userguide/agents.html)
- [How Amazon Bedrock Agents work](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-how.html)
