# DVA-C02 question style guide

How questions in `questions/*.json` are written. The goal is practice that feels like the real exam while staying traceable to current AWS documentation.

## What the exam guide says

From the official DVA-C02 exam guide (version 1.3, `blueprint.json` → `guide`):

- **Multiple choice**: one correct response and three incorrect responses (distractors).
- **Multiple response**: two or more correct responses out of five or more options.
- Distractors are "response options that a candidate with incomplete knowledge or skill might choose" and are "generally plausible responses that match the content area".
- Content is weighted by domain: Development with AWS Services 32%, Security 26%, Deployment 24%, Troubleshooting and Optimization 18%.

## Bank format (enforced by `content:validate`)

- `single`: exactly 4 options, exactly 1 correct.
- `multi`: exactly 5 options, at least 2 correct and never all 5. The prompt ends with "(Select TWO.)", "(Select THREE.)" or "(Select FOUR.)" to match the number of correct options (rule `select-count`).
- `single` prompts carry no "(Select ...)" label.
- Every question has a lowercase kebab-case `key`, a `topicSlug` that exists in `structure.json`, a blueprint `taskStatement` (e.g. `"1.2"`), at least one tag, and at least one source citation.

## Option ids

- Every option has an `id`: lowercase letters, unique within its question. New questions use `a`, `b`, `c`, ... in file order. Letters carry no meaning, and the app shuffles the display order.
- An id is permanent, because quiz attempts refer to it. Reordering options keeps their ids. Rewording an option, or fixing a typo, keeps its id too.
- If an option becomes a **different idea**, give it a new id that the question has never used, and do not reuse the id of an option you removed. Then a past answer can never be read as choosing something else.
- Changing a question from `single` to `multi`, or changing its number of options, needs a new `key` (see the derive-questions command).
- A missing or repeated id fails `pnpm content:validate`, and the app refuses to start.

## Writing rules

1. **Ground every fact.** Every claim in the correct answer and the explanation must come from a cited section of a source in `sources.json`. If the docs don't say it, don't test it.
2. **Test a task statement.** Pick a "Knowledge of" or "Skills in" bullet from the task statement in `blueprint.json` and write a question that needs that knowledge or skill to answer.
3. **Use a scenario.** Prefer "A developer…/A company…/An application…" stems with a concrete situation and constraint (least operational overhead, most cost-effective, lowest latency, without changing code), the way the exam does. Keep stems to one or two short sentences of context plus the question.
4. **Make distractors plausible.** Use real AWS services, settings, or API names that someone with partial knowledge might choose: a related but wrong service, the right service with the wrong setting, or a step that would help a different problem. Never use joke options, "All of the above", "None of the above", or options that are obviously wrong by grammar or length.
5. **One best answer.** For `single`, exactly one option must be defensible from the docs. For `multi`, every correct option must be independently correct, and no distractor may also be correct.
6. **Explain every option.** The explanation says why the correct option(s) are right and briefly why each distractor is wrong, using the docs' wording where possible. Do not paste long passages: paraphrase, since the documentation text itself is not redistributed.
7. **Keep it current and specific.** Avoid numbers that change often (quotas, prices) unless the cited section states them, and prefer behavior over trivia.
8. **Difficulty.** `easy`: recall of one fact. `medium`: apply a concept to a scenario. `hard`: choose between several valid-looking designs or combine two concepts.
9. **No copying exam content.** Never reproduce real exam questions or leaked material; derive everything from the documentation.

## Citations

- Cite with `{ "sourceId", "anchor", "sha256" }`. Get the anchors and hashes with `pnpm content:hashes <sourceId>` after `pnpm content:fetch`.
- Cite every section the question depends on (often two: the rule and its exception). Fewer, precise citations are better than citing a whole page's intro.
- When `pnpm content:check` reports a question as stale, re-read the changed section. Update the question if the facts changed, then refresh the citation hash, even when nothing else changes.
