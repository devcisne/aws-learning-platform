## What a release strategy decides

A release replaces running code while users keep arriving. A release strategy answers two questions: **which compute gets the new version**, and **how much traffic reaches it, and when**. The answers fix what a bad release costs you: how many users see the defect, whether capacity drops, whether two versions run at once, what extra resources you pay for, and how you get back.

Exam scenarios are usually built from those costs. A stem says that downtime is unacceptable, or that only a few users may be exposed, or that no additional instances may be launched. Each constraint removes some strategies, and what remains is the answer.

## The five patterns

### All at once

Everything moves to the new version in one step. It is the fastest and simplest, and every user meets a defect immediately. What it does to availability depends on where it happens. Updating existing servers all together can take the application out of service for a moment. Switching all traffic to a new copy that is already running, as with a Lambda function version, has no such gap, but still no early warning.

### Rolling

The existing fleet is updated a **batch** at a time. Some instances are out of service while they are updated, so capacity drops unless you add instances first. Old and new code serve users side by side, so the two must be compatible with each other and with shared data. A failure part of the way leaves a mixed fleet, and going back means deploying the old version again.

CodeDeploy calls this an **in-place** deployment. Elastic Beanstalk has rolling policies, and an ECS service has a rolling update.

### Blue/green

The new version (**green**) is created next to the current one (**blue**), and traffic is redirected. You can test green before any user reaches it, and as long as blue still exists, going back is another redirection with no reinstallation. The price is running two copies for a while.

The word covers slightly different things. In CodeDeploy, every Lambda and ECS deployment is blue/green, even when the traffic moves gradually. In Elastic Beanstalk it means a second environment and a swap of the environment URLs.

### Canary

A small share of traffic goes to the new version first. After a waiting period, **the rest moves in one step**. There are exactly two increments. A defect found during the wait affects only the small share.

### Linear

Traffic moves in **equal increments** with equal waits between them, for example another 10 percent every few minutes. Exposure grows steadily, so problems that only appear under higher load have a chance to show before everyone is moved. The release takes longer than a canary with a similar first step.

| Pattern | Early exposure | Traffic steps |
| --- | --- | --- |
| All at once | Everyone | One |
| Canary | A small share | Two |
| Linear | Grows by equal steps | Several |

## Reading a canary against a linear release

Take a Lambda release where version 2 replaces version 1. With a canary of 10 percent and 5 minutes, 10 percent of requests reach version 2 immediately, and after five minutes the other 90 percent follow. With a linear release of 10 percent every 3 minutes, the share is 10, then 20, then 30, and so on, three minutes apart, until it reaches 100.

Which is safer depends on the worry. If the question is "does the new code work at all with real input?", a canary answers it and finishes quickly. If the question is "does it still work when it carries much of the load, for instance against a database with limited connections?", a linear release raises the load in stages.

Neither helps if nobody is watching. A canary with a tiny share of a quiet service may see no requests of the failing kind during its wait. Choose the share and the wait so that the new version receives enough traffic to judge, and connect alarms so that the judgment happens without a person.

## Who offers which

The same pattern is configured in different places. Match the thing being released to the mechanism.

| What you release | Mechanism | Patterns |
| --- | --- | --- |
| Code on EC2 or your own servers | CodeDeploy | In-place (all at once or in batches); blue/green on EC2 only |
| Lambda function version | CodeDeploy, AWS SAM | All at once, canary, linear |
| Lambda, by hand | Weighted alias | Any split you set |
| ECS service | CodeDeploy, or ECS itself | Rolling (ECS), blue/green, canary, linear |
| Elastic Beanstalk application | Deployment policy, URL swap | All at once, rolling (with or without an extra batch), immutable, traffic splitting, blue/green |
| REST API configuration | API Gateway stage canary | Canary |

Weighted aliases are taught in "Versions, aliases and weighted routing", Beanstalk policies in "Elastic Beanstalk deployment policies", API canaries in "Stages, releases and monitoring", and ECS rolling, blue/green and canary strategies in "Deploying ECS services". The next two lessons cover CodeDeploy.

## Linear deployments in ECS

Besides the strategies in the ECS lesson, ECS has a built-in **linear** strategy. You set:

- the **step percent**, the share moved in each increment;
- the **step bake time**, the wait between increments;
- the **deployment bake time**, how long the old revision keeps running after all traffic has moved.

The new revision first runs next to the old one and can receive test traffic. Then production traffic shifts step by step. After the last step there is no further step wait, only the deployment bake time, and then the old revision is terminated. While the old revision is still running, rolling back is quick.

A **lifecycle hook** runs a Lambda function, or pauses until you call `ContinueServiceDeployment`, at a stage of the deployment. Hooks on the two production traffic shift stages (before a shift and during it) are invoked at **every** step, so a check there repeats as exposure grows. Stages have time limits, and a stage that reaches 24 hours fails the deployment and starts a rollback. Pause hooks are different: their timeout can be configured up to 14 days.

Both revisions run during the release, which may double resource use, and it takes longer than an all-at-once shift.

## Compatibility during a release

Rolling, canary, linear and often blue/green all have a period in which both versions handle requests. Design the change for it. If version 2 writes records in a shape that version 1 cannot read, a user whose next request lands on version 1 gets an error, and a rollback leaves unreadable data behind. Moving traffic back restores code, not data.

## How the exam asks

- *"Only a small percentage of users may see the new version at first, then everyone."* Canary.
- *"Increase traffic in equal steps at a fixed interval."* Linear.
- *"Test the new version completely before any user reaches it, and switch back quickly."* Blue/green.
- *"Update the existing instances without launching new ones, and stay available."* Rolling, or in-place with a batch size below the whole fleet.
- *"Fastest release, short disruption acceptable."* All at once.
- **Trap:** treating canary and linear as synonyms. A canary has two increments; a linear release has equal repeated ones.
- **Trap:** choosing rolling to limit the percentage of *traffic*. Batches control how many instances change, not a chosen traffic share.
- **Trap:** assuming blue/green limits who sees a defect. If all traffic moves at once, everyone does. The limit comes from a canary or linear shift.
- **Trap:** choosing an in-place deployment for Lambda or ECS in CodeDeploy. Those platforms do not have it.

## Recap

- Decide from the constraint: exposure, capacity, extra cost, mixed versions, way back.
- All at once: one step. Rolling: batches of the same fleet. Blue/green: a second copy.
- Canary: small share, wait, the rest. Linear: equal steps.
- ECS has its own linear strategy, with hooks that can repeat at every step.
- Two live versions must be compatible, and traffic rollback does not undo data changes.

## Sources

- [What is CodeDeploy?](https://docs.aws.amazon.com/codedeploy/latest/userguide/welcome.html)
- [CodeDeploy primary components](https://docs.aws.amazon.com/codedeploy/latest/userguide/primary-components.html)
- [Working with deployment configurations in CodeDeploy](https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-configurations.html)
- [Deploying applications to Elastic Beanstalk environments](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.deploy-existing-version.html)
- [Amazon ECS linear deployments](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-linear.html)
- [Amazon ECS canary deployments](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/canary-deployment.html)
- [Set up an API Gateway canary release deployment](https://docs.aws.amazon.com/apigateway/latest/developerguide/canary-release.html)
- [Implement canary deployments using a weighted alias](https://docs.aws.amazon.com/lambda/latest/dg/configuring-alias-routing.html)
