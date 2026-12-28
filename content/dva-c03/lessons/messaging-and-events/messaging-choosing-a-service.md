## First question: must the caller wait?

Before choosing a messaging service, decide whether messaging is the answer at all.

In a **synchronous** pattern the caller sends a request and waits for the result, as with a client calling a Lambda function through API Gateway. It is simple and the caller learns at once whether it worked, but the caller is tied to the backend's availability and speed.

In an **asynchronous** pattern the caller hands over the work and moves on. SQS, SNS and EventBridge are all asynchronous. Choose it when the work is slow or bursty, when several systems react to one fact, or when a failure downstream must not fail the request. Accept in exchange that the result arrives later, by some other route, and that consumers must cope with repeats.

A common shape combines both: the API answers synchronously with "accepted" after storing the job in a queue, and workers process it afterwards. API Gateway integrations are covered in "Integrations and the Lambda proxy contract".

## Three jobs

The services overlap, but each has a job it does best:

- **SQS** is a **buffer for work**. A consumer pulls a message when it is ready and deletes it when done. Each piece of work is meant to be done once by one of the workers.
- **SNS** is a **broadcast**. A message published to a topic is pushed to every subscriber. It reaches people too: email, SMS and mobile push.
- **EventBridge** is a **router**. A bus receives events from your code, AWS services and SaaS partners, and rules decide by content what goes where.

| | SQS | SNS | EventBridge rules |
|---|---|---|---|
| Delivery | Consumer pulls | Push | Push |
| Receivers | Competing workers | Every subscription | Targets of matching rules |
| Keeps messages | Until deleted or expired | While retrying; FIFO topics can archive | Only with an archive |

A few decisions follow directly.

**"Who should get it?"** One worker out of a pool: a queue. Every one of several systems: a topic or a bus.

**"Can the consumer be offline or slow?"** Put a queue in front of it. Only the queue lets the consumer choose the pace.

**"Who decides where it goes?"** With SNS, each subscriber opts into a topic and may filter it. With EventBridge, rules match the whole event, including fields in the body, and events from AWS services arrive without you publishing anything.

## Choosing between SNS and EventBridge

Both deliver one message to several places, so scenarios separate them by the details.

Signals for **SNS**:

- Simple fan-out to queues or functions, especially of your own messages.
- Notifying people by email, text or mobile push.
- Ordered fan-out: a FIFO topic with FIFO queues.
- Delivery to your own HTTPS endpoint with a custom retry policy.

Signals for **EventBridge**:

- Reacting to changes in AWS services or SaaS applications.
- Routing on the content of events to many different kinds of target.
- Reshaping the event for a target without code.
- Replaying past events from an archive (SNS documents archiving and replay for FIFO topics, so weigh the other requirements too).
- Calling an external API as a target.

The newer EventBridge Custom Event Bus adds ordering, deduplication and built-in retention. Do not assume "EventBridge cannot order" without checking which bus a question names: the rule-based (Classic) buses cannot.

A managed broker is a third path. **Amazon MQ** is for moving applications that already use a message broker and depend on protocols or APIs such as JMS, AMQP or MQTT. For new applications, SQS and SNS are recommended.

## Combine them

Real designs chain the services, each covering another's gap.

- **Topic, then queues.** Broadcast from SNS, buffering and independent retries from SQS.
- **Rule, then queue.** EventBridge routes, a queue absorbs the rate. A rule that invokes a function directly pushes events as fast as they arrive; with a queue between, the consumer sets the pace.
- **Pipe, then bus.** A pipe reads one source, such as a DynamoDB stream, and the bus distributes what it reads to many targets.

When a consumer such as a database can take only so much, the queue is the part that protects it. For a Lambda consumer you also limit how many instances the queue drives, which "Consuming SQS queues" explains.

## Where failed messages go

Each hop has its own safety net. Picking the wrong one is a favorite exam distractor.

| Failure | Where to keep the message |
|---|---|
| A consumer keeps failing on a queue message | DLQ named in the queue's redrive policy |
| SNS cannot deliver to a subscriber | DLQ on the subscription |
| EventBridge cannot deliver to a target | DLQ on the rule's target |
| A function fails an asynchronous event | Destination or DLQ on the function |

The retry behavior differs as well. A queue message returns after the visibility timeout until it is deleted, moved or expired. SNS retries only server-side errors, for SQS and Lambda endpoints over as long as 23 days. EventBridge retries for 24 hours and 185 attempts by default.

Read the failure in the scenario from the point of view of **who was holding the message**. If a topic delivered to a queue and the consumer then failed, SNS did its job: the DLQ belongs on the queue.

## Duplicates and order

Assume any of these paths can hand your consumer the same thing twice: a standard queue by design, a FIFO queue when a message is not deleted in time, a replayed archive, and your own producer retrying a publish. An idempotent consumer is the answer that survives all of them.

For order, every hop must preserve it. A FIFO topic feeding a standard queue loses it at the last step. A FIFO queue fed by something unordered keeps only the order in which messages arrive. And order is per message group, so choose the group from the thing whose history matters.

## Permissions

Pushing into a queue needs the queue to allow it. A topic delivering to a queue needs the queue's access policy to let SNS send. EventBridge needs permission for each target, through an IAM role or the target's resource-based policy, and a queue policy for a DLQ set through the API. A missing permission is a failure that retrying does not fix: SNS treats it as a client-side error, and EventBridge does not retry it, sending the event straight to the DLQ if one is configured and otherwise dropping it. When a new integration delivers nothing and no code runs, check permissions first.

## How the exam asks

The stem usually gives a requirement and a constraint. Turn each phrase into a property:

- *"Without losing requests during spikes"*: a buffer, so SQS.
- *"Each of these systems must receive every order"*: fan-out, so SNS or EventBridge, usually with a queue each.
- *"In the order submitted, per account"*: FIFO with a message group.
- *"When a resource changes state"*: an EventBridge rule.
- *"Send a text message or email"*: SNS.
- *"Migrate from a JMS broker with minimal change"*: Amazon MQ.
- *"Least operational overhead"*: a built-in feature (filter policy, input transformer, redrive policy) instead of a function you write and run.

The traps:

- One shared queue for consumers that each need every message.
- A topic alone for a consumer that must control its own pace.
- A DLQ on the wrong hop.
- Polling a service on a schedule to detect changes that it already publishes as events.
- Choosing asynchronous messaging when the caller needs the result in the response.

## Recap

- Synchronous when the caller needs the answer now; otherwise messaging.
- Queue to buffer, topic to broadcast, bus to route.
- Combine them: fan out, then queue for each consumer.
- Match the DLQ to the hop that failed.
- Design consumers for duplicates; keep FIFO at every hop if order matters.

## Sources

- [What is Amazon Simple Queue Service?](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html)
- [What is Amazon SNS?](https://docs.aws.amazon.com/sns/latest/dg/welcome.html)
- [What Is Amazon EventBridge?](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-what-is.html)
- [What is the EventBridge Custom Event Bus?](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-what-is.html)
- [Event bus targets](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-targets.html)
- [Using dead-letter queues in EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html)
- [How EventBridge retries delivering events](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html)
- [Amazon SNS dead-letter queues](https://docs.aws.amazon.com/sns/latest/dg/sns-dead-letter-queues.html)
- [Amazon SNS message delivery retries](https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html)
- [Amazon SNS message ordering details for FIFO topics](https://docs.aws.amazon.com/sns/latest/dg/fifo-topic-message-ordering.html)
