## AI tools that help you write the code

So far the model has been part of your application. The exam also expects you to use AI while **building** it: to generate, review and improve code. The AWS tool to know is **Amazon Q Developer**, a generative AI assistant built on Amazon Bedrock. It can chat about code and AWS, complete code as you type, generate new code, scan for security vulnerabilities and upgrade code.

In an IDE it is an extension for Visual Studio Code, JetBrains IDEs, Visual Studio and Eclipse (preview). There is a Free tier and a Pro subscription, and you can sign in to the IDE with an AWS Builder ID without an AWS account. The chat that used to appear in the AWS Management Console under this name is now called the AWS assistant.

**Know the dates.** AWS will end support for the Amazon Q Developer **IDE plugins on April 30, 2027**, and points to **Kiro** for similar capabilities: inline suggestions, chat, code generation and agentic coding. The Amazon Q Developer command line tool has already been renamed Kiro.

## Choosing the feature

The useful skill is matching a need to a feature:

| Need | Feature |
| --- | --- |
| Finish the line or function I am typing | Inline suggestions |
| Understand or change a selected block | Explain, Refactor, Fix, Optimize |
| Unit tests for a file or selection | Generate tests |
| Find vulnerabilities and quality problems | Code review |
| Move a Java application to a newer version | Code transformation |
| Make answers follow team standards | Project rules |

## Inline suggestions

As you type, Q proposes code from what you have written, your comments and the file name, from a single line to a whole function. A descriptive comment or function name is often enough for it to propose the body, including calls to AWS SDKs. You accept or ignore each suggestion, can cycle through alternatives, and can pause suggestions.

Suggestions can be **customized** to a team's internal libraries, proprietary techniques and code style. That is different from project rules, below, which shape chat.

## Working on selected code

Highlight code, right-click and choose an action:

- **Explain**: describe it in plain language, for example when you inherit a module;
- **Refactor**: improve readability or efficiency;
- **Fix**: debug it;
- **Optimize**: improve performance;
- **Generate tests**: create unit tests for the selection or the current file;
- **Send to prompt**: put it in the chat and ask your own question.

You then copy the result or insert it in place of the original. Nothing about generated code is proven correct by being generated. Read it, run it and test it like a colleague's change, and look hardest at what a happy-path suggestion tends to skip: errors, retries, concurrency and permissions.

## Project rules

A team can write its standards once and have chat apply them for every developer. Rules are **Markdown files in `.amazonq/rules`** at the project root. Q uses them automatically as context when anyone chats within the project.

```markdown
All Amazon S3 buckets must block public access and enforce SSL.
All Python functions must use type hints.
```

Because the files live in the project, they are versioned and shared with the code. A developer can switch individual rules on or off for a chat session, so rules guide the assistant; they are not an enforcement gate. To *enforce* a standard you still need a check that fails, such as a test or a pipeline step.

## Code review

A code review looks for security and quality problems, using both generative AI and rule-based detectors built from AWS and Amazon security practice. It finds:

- **security vulnerabilities** in your source (static analysis), such as SQL injection, cross-site scripting and resource leaks;
- **secrets**, such as hardcoded passwords and connection strings;
- **infrastructure as code** misconfigurations;
- **code quality** issues, including performance and AWS best practices;
- **deployment risks**;
- problems in **third-party dependencies** (software composition analysis).

Scope is the part that is easy to get wrong. Asked simply to review your code, Q looks only at the **changes** in the active file, as `git diff` reports them, or the whole file if there is no diff. Asking for a project review also starts with the changes, and covers the entire codebase when there is no diff. It skips unsupported languages, test code and open source code.

You can also turn on **auto reviews**, which check code as you write. They handle much smaller inputs than a file or project review (200 KB of source, against 50 MB), so they are a fast first signal and not a full audit.

Each finding has a **severity**, assigned by the detector using the Common Vulnerability Scoring System, which weighs how a flaw could be exploited and what access it would give:

| Severity | What to do |
| --- | --- |
| Critical | Fix immediately |
| High | Fix as a near-term priority |
| Medium | Plan a fix; risk of crashes or unavailability |
| Low, Info | No action needed on their own |

A secret that a review finds has already been written into a file, so moving it to a secrets store is only part of the job; handling exposed secrets belongs to the Security topics.

## Upgrading Java

Code transformation upgrades a Java application in the IDE: it updates deprecated APIs and can upgrade libraries and frameworks. Java 8, 11 and 17 can each be upgraded to Java 17 or Java 21; Java 21 code can only target 21. It works in Visual Studio Code and JetBrains IDEs.

The conditions explain failures. The project must use **Maven** and **build successfully** first, in a limited time, with the matching JDK installed locally. It must not need resources on a private network during the build, such as a unit test that connects to a database in a VPC.

The JDK upgrade makes the minimum changes needed for the code to work on the new version. You can supply a YAML file listing dependencies and target versions, and when each kind is upgraded differs:

- **First-party** dependencies (your organization's own libraries) named in the file are upgraded **during the JDK upgrade**.
- **Third-party** dependencies are upgraded in a **separate transformation** afterwards (17 to 17, or 21 to 21).

You review the diff and summary and accept or reject the result.

## How the exam asks

- *Every developer's assistant should follow the same conventions.* Project rules in `.amazonq/rules`, not a wiki page or a prompt each person types.
- *Find hardcoded credentials or injection flaws before commit.* A code review. Refactor and Optimize improve code; they are not security scans.
- *Get suggestions while typing that reflect internal libraries.* Customized inline suggestions.
- *Upgrade Java 8 to 17 with little manual rewriting.* Code transformation, not asking chat file by file.
- *The review missed a problem in a test file or an unchanged part.* Check what was in scope.
- *Trap:* treating AI output as verified. The developer remains responsible for testing and review.

## Recap

- Inline suggestions complete code; selection actions explain, refactor, fix, optimize and write tests.
- Project rules in `.amazonq/rules` carry team standards into chat.
- Code review covers SAST, secrets, IaC, quality, deployment risk and dependencies, by default on your changes.
- Code transformation upgrades Maven-based Java projects.
- IDE plugin support ends April 30, 2027; Kiro is the successor.

## Sources

- [What is Amazon Q Developer?](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/what-is.html)
- [Amazon Q Developer IDE plugins end of support](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/q-developer-ide-end-of-support.html)
- [Upgrade to Kiro](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/upgrade-to-kiro.html)
- [Generating inline suggestions](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/inline-suggestions.html)
- [Explaining and updating code](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/explain-update-code.html)
- [Creating project rules](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/context-project-rules.html)
- [Reviewing code](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/code-reviews.html)
- [Code issue severity](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/code-issue-severity.html)
- [Upgrading Java versions](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/code-transformation.html)
