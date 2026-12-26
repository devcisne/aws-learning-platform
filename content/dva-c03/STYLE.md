# DVA-C03 content style guide

How lessons in `lessons/<topic>/<lesson>.md` and questions in `questions/*.json` are written. The goal is study material that feels like the real exam while staying traceable to current AWS documentation.

## Lessons

A lesson teaches one part of a topic well enough that the reader does not need to open the AWS page. A topic has several lessons, in study order, each with its own entry in `structure.json` (slug, title, one-sentence summary, `awsDocsUrl` of the main page).

### Rules

1. **Length.** 6 to 8 minutes of reading: about 1,200 to 1,600 words, counting code and tables. If a lesson needs more, split it.
2. **Teach, with the why.** Explain how the service behaves and the reason it behaves that way, so the reader can work out the answer to a case the lesson did not mention. A list of facts is not a lesson.
3. **Ground every statement.** Each fact comes from a page in `sources.json` (cached in `content/.cache`). If the docs do not say it, leave it out. Do not write from memory, and do not "fix" a page: when two pages disagree, use the more specific one and report the conflict.
4. **Own words.** Paraphrase. Never paste passages of documentation, and keep quoted fragments to a few words.
5. **Examples.** Short code or configuration (Python or Node.js, plus CLI or YAML where that is how the thing is set) where they make a behavior clearer. An example is a few lines, runs as written or is marked as a sketch, and has a comment only where the reason is not visible.
6. **Numbers.** Give a limit, default or range only when a cited page states it, and say what it is a limit of. Prefer the behavior over the number. A number that is a default and can be raised says so.
7. **Later topics.** If a lesson needs an idea that belongs to another topic, mention it in one sentence and say it comes later. Do not teach it twice.
8. **Exam angle.** Say how the exam tends to ask about the topic: the kind of scenario, the constraint in the stem (lowest latency, least operational overhead, without code changes), and the choice that is usually being tested.
9. **Traps.** List the common wrong turns: the plausible but wrong service, setting or assumption, and why it fails.
10. **Recap.** Finish the body with a short list of what to remember.
11. **Sources.** The last section is `## Sources`: a list of links to the AWS pages the lesson used, with the `.html` address (the readable page, not the `.md` file used for fetching) and the page title.

### Structure

A lesson body is built from `##` sections. Suggested order, adapted to the topic:

1. `##` sections that teach, one idea each.
2. `## How the exam asks about this`
3. `## Common traps`
4. `## Recap`
5. `## Sources`

### Markdown the app renders

The page shows the lesson title as its own heading, so the body starts at level 2 and goes down one level at a time (`content:validate` refuses `#` and skipped levels). The renderer supports:

- headings, paragraphs, bold, italic and inline code;
- bulleted and numbered lists, and task lists;
- fenced code blocks (shown in a block that scrolls sideways; there is no syntax coloring, so do not rely on it);
- tables in the GitHub style (they scroll sideways when wide, so keep them to three or four narrow columns);
- links (addresses on other sites open in a new tab) and block quotes.

It does not render raw HTML, so do not use `<br>`, `<details>` or similar. Do not use images: there is no place to store them. A `#` line inside a code block is code, not a heading.

## Questions

How questions are written. They follow the same grounding rule as lessons: nothing is tested that a cited page does not say.

### What the exam guide says

From the official DVA-C03 exam guide (the pages listed in `blueprint.json` → `guide`):

- **Multiple choice**: one correct response and three incorrect responses (distractors).
- **Multiple response**: two or more correct responses out of five or more options.
- Distractors are "response options that a candidate with incomplete knowledge or skill might choose" and are "generally plausible responses that match the content area".
- Content is weighted by domain: Development with AWS Services 30%, Security 26%, Testing and Deployment 22%, Troubleshooting and Optimization 22%.
- Each task statement lists numbered skills (for example 1.2.3). They say what the exam can ask; there are no separate "knowledge" lists.

### Bank format (enforced by `content:validate`)

- `single`: exactly 4 options, exactly 1 correct.
- `multi`: exactly 5 options, at least 2 correct and never all 5. The prompt ends with "(Select TWO.)", "(Select THREE.)" or "(Select FOUR.)" to match the number of correct options (rule `select-count`).
- `single` prompts carry no "(Select ...)" label.
- Every question has a lowercase kebab-case `key`, a `topicSlug` that exists in `structure.json`, a blueprint `taskStatement` (e.g. `"1.2"`), at least one tag, and at least one source citation.

### Option ids

- Every option has an `id`: lowercase letters, unique within its question. New questions use `a`, `b`, `c`, ... in file order. Letters carry no meaning, and the app shuffles the display order.
- An id is permanent, because quiz attempts refer to it. Reordering options keeps their ids. Rewording an option, or fixing a typo, keeps its id too.
- If an option becomes a **different idea**, give it a new id that the question has never used, and do not reuse the id of an option you removed. Then a past answer can never be read as choosing something else.
- Changing a question from `single` to `multi`, or changing its number of options, needs a new `key` (see the derive-questions command).
- A missing or repeated id fails `pnpm content:validate`, and the app refuses to start.

### Writing rules

1. **Ground every fact.** Every claim in the correct answer and the explanation must come from a cited section of a source in `sources.json`. If the docs don't say it, don't test it.
2. **Test a skill.** Pick a skill of a task statement in `blueprint.json` and write a question that needs that skill to answer. The question's `taskStatement` is the task the skill belongs to.
3. **Use a scenario.** Prefer "A developer…/A company…/An application…" stems with a concrete situation and constraint (least operational overhead, most cost-effective, lowest latency, without changing code), the way the exam does. Keep stems to one or two short sentences of context plus the question.
4. **Make distractors plausible.** Use real AWS services, settings, or API names that someone with partial knowledge might choose: a related but wrong service, the right service with the wrong setting, or a step that would help a different problem. Never use joke options, "All of the above", "None of the above", or options that are obviously wrong by grammar or length.
5. **One best answer.** For `single`, exactly one option must be defensible from the docs. For `multi`, every correct option must be independently correct, and no distractor may also be correct.
6. **Explain every option.** The explanation says why the correct option(s) are right and briefly why each distractor is wrong, using the docs' wording where possible. Do not paste long passages: paraphrase, since the documentation text itself is not redistributed.
7. **Keep it current and specific.** Avoid numbers that change often (quotas, prices) unless the cited section states them, and prefer behavior over trivia.
8. **Difficulty.** `easy`: recall of one fact. `medium`: apply a concept to a scenario. `hard`: choose between several valid-looking designs or combine two concepts.
9. **No copying exam content.** Never reproduce real exam questions or leaked material; derive everything from the documentation.

### Citations

- Cite with `{ "sourceId", "anchor", "sha256" }`. Get the anchors and hashes with `pnpm content:hashes <sourceId>` after `pnpm content:fetch`.
- Cite every section the question depends on (often two: the rule and its exception). Fewer, precise citations are better than citing a whole page's intro.
- When `pnpm content:check` reports a question as stale, re-read the changed section. Update the question if the facts changed, then refresh the citation hash, even when nothing else changes.
