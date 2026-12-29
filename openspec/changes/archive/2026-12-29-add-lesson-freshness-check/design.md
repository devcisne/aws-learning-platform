# Design

## Decisions

**Page-level fingerprints.** A page's fingerprint is one hash over its section hashes in `sources.lock.json`. Rejected: section citations per lesson (means revisiting all 142 lessons). Cost: any edit to a page flags the lesson, relevant or not.

**The lesson's `## Sources` list is the input.** No second list to maintain. A listed `.html` URL matches the manifest entry with the same page as `.md`. A URL with no manifest entry or lock entry is reported, never ignored.

**A separate committed file, `content/dva-c03/lessons.lock.json`**, keyed `topic/lesson`, holding source id to fingerprint. `content:fetch` never writes it, so it stays the reviewed baseline. Rejected: fields in `sources.lock.json` (overwritten by fetch).

**`content:reviewed <topic/lesson>... | --all`** records current fingerprints. The initial baseline is `--all`, which assumes the lessons match the cached pages; they were written from them days ago.

**Report, not failure of the app.** As for questions: the app starts normally; the check exits non-zero.

## Cases reported

Page changed; source added to or removed from the lesson since review; lesson never reviewed; URL not in the manifest; lesson with no Sources list.
