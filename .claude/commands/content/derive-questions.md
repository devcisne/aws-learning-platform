---
name: "Content: Derive questions"
description: "Write or refresh DVA-C02 questions from current AWS documentation, with citations"
category: "Content"
tags: ["content", "question-bank"]
---

Write or refresh DVA-C02 practice questions grounded in the official AWS documentation.

**Input**: `$ARGUMENTS` names what to work on: a blueprint task statement (e.g. `1.2`), a topic slug, a source id, `stale` (refresh questions reported by `content:check`), or a question key. An optional count says how many new questions to write (default 5).

All paths are relative to the repo root; content lives in `content/dva-c02/`.

## Steps

1. **Load the rules.** Read `content/dva-c02/STYLE.md` and follow it exactly. Read `blueprint.json` and find the task statement(s) in scope, including their "knowledge" and "skills" bullets.

2. **Pick sources.**
   - Use sources already in `sources.json` when they cover the scope.
   - Otherwise, find the relevant AWS documentation pages (each guide has an index at `https://docs.aws.amazon.com/<guide-path>/llms.txt`), and add them to `sources.json` with a kebab-case `id`, the page's `.md` URL, and its title. Only use `docs.aws.amazon.com` pages.
   - Run `pnpm content:fetch`. It fetches politely, so let it take its time, and never fetch pages with other tools for writing questions.

3. **Read the cached pages** in `content/.cache/<sourceId>.md` and list anchors and hashes with `pnpm content:hashes <sourceId>`. Only use facts stated in those sections.

4. **Write or update questions** in `content/dva-c02/questions/<domain-slug>.json`:
   - New questions get a new descriptive kebab-case `key`. Never reuse or rename an existing key.
   - Every option has a permanent `id`; follow "Option ids" in `STYLE.md`.
   - When refreshing a question, keep its `key` and option count. Changing a single into a multi, or the number of options, needs a new key, and the old question is removed. Removing or editing a question is safe: attempts keep their own copy of what was asked.
   - `topicSlug` must exist in `structure.json`. If the right topic doesn't exist, stop and say so rather than inventing one.
   - Cite every section relied on, with the hash printed by `content:hashes`.
   - Spread correct answers across option positions; don't always put the right answer first.

5. **Challenge each question.** Try to defend every wrong option as correct using the cited page. If you can, rewrite the option or make the prompt more specific. Name the exact service variant when the answer depends on it (for example, REST API or HTTP API).

6. **Validate.** Run `pnpm content:validate` and `pnpm content:check`. Fix every reported problem before finishing.

7. **Report** which questions were added or changed (keys), which sources were added, and anything the docs didn't support that you skipped. The diff is reviewed before it is committed. The app loads new content when it restarts.

## Guardrails

- Do not call the Claude API or any other generation service. This command runs in Claude Code.
- Do not commit the cache (`content/.cache/`) or paste long documentation passages into questions.
- Do not touch application code from this command.
