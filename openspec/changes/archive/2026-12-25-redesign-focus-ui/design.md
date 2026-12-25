# Design

## Context

See proposal.md for motivation and `mockup.html` for the look. The mockup shows direction and values, not final copy: its scores and the long lesson are samples. The owner expects to adjust details after seeing the first implementation, so the structure must make such changes cheap.

Today colors are written as Tailwind palette classes with a `dark:` twin, over 200 of them in the components. Changing a color means editing many files.

## Goals / Non-Goals

**Goals:**
- One place to change color, type and spacing.
- Reading and answering are the calmest parts of the app.
- At least the accessibility we have now.

**Non-Goals:**
- A component library or a design system beyond what these screens use.

## Decisions

### 1. Semantic tokens instead of palette classes
`globals.css` defines the mockup's palette as CSS variables per color scheme and exposes them to Tailwind: `bg`, `panel`, `ink`, `muted`, `line`, `control` (borders of inputs), `soft`, `positive`, `negative` and their backgrounds. Components use only these (`bg-panel`, `text-muted`) and need no `dark:` variants. Remaining palette classes, `glass-card`, gradients and shadows are removed.

Text pairs reach 4.5:1 and `control` reaches 3:1 against its background, in both schemes. The mockup's `line` is too faint for inputs, which is why `control` is separate. A small test computes these ratios from the variables, so a later color tweak cannot quietly break them.

*Rejected:* restyling class by class. It costs the same now and makes every later adjustment expensive. *Rejected:* a component library such as shadcn/ui. We have about ten simple components, and native controls already behave correctly.

### 2. Type
Newsreader for headings and question text, Figtree for everything else, IBM Plex Mono for code. All load through `next/font`, which serves them from our own server. Body text is 16-18 px, lessons 18 px with lines of about 68 characters.

*Cost:* three font families instead of two. Only the weights in use are loaded.

### 3. Three page shells
- `AppShell`: sidebar plus content. All signed-in pages, including the summary of a finished attempt.
- `FocusShell`: a thin header with "Leave quiz". A running practice attempt.
- `ExamShell`: exam panel plus content. A running exam.

The attempt page picks the shell from the attempt. `AttemptView`, which moves focus to the summary when an attempt ends, must stay mounted around both, so it wraps the shell instead of sitting inside it.

The sidebar is rendered by each page through `AppShell`, not by a shared Next.js layout. The same address shows a question without the sidebar and then a summary with it, and a layout would also keep showing old scores after a quiz because layouts do not re-render on navigation. Each page still calls `requireUser()` itself.

*Cost:* the sidebar renders on every navigation and its scroll position is not kept. With about 20 topics that is acceptable; folding domains keeps it short.

### 4. Collapsing the sidebar
- **One toggle button** at the top left, in the same place in both states, so it never moves under the pointer and keeps keyboard focus. It has `aria-expanded` and `aria-controls`, and its label says "Hide sidebar" or "Show sidebar".
- **Collapsed means gone,** not a strip of icons: topics have no meaningful icons, and the point is an undisturbed page. The content column stays the same width and is centered in the free space. Hidden links are out of the tab order.
- **Domains fold** with native `<details>`. The domain of the open topic is always unfolded when its page opens.
- **Remembered in one cookie** (`sidebar`, one year, `SameSite=Lax`) holding whether it is hidden and which domains are folded. The server reads it, so the first paint is already right. It is written in the browser, holds nothing sensitive, and is validated with Zod: anything unexpected means "open". It is per browser, not per account.
- **Below the `lg` breakpoint** (1024 px) the sidebar is a menu under the top bar, closed on every page load. That state is not remembered and does not change the desktop choice.

*Rejected:* `localStorage`, because the server cannot read it and the sidebar would flash open on every page. *Rejected:* a column in the database, a migration for something that belongs to the screen in front of you.

### 5. Accuracy per topic
`topicAccuracies(deps, userId)` finalizes overdue exams, loads the answers with the existing query and returns, per catalog topic with at least one answer, `round(correct / answered * 100)`. Only answered questions of completed attempts count, in all modes, the same basis as recommendations but without their minimum of 3.

Links render immediately and the numbers stream in. No answers: no number. If the numbers fail, the links stay, the error is logged and nothing else is shown, because an error message in the navigation of every page would be worse than a missing number. The number has a text label for screen readers.

### 6. Overview
Order: next step, domains, recent attempts.

- **Next step** uses the first recommendation: heading "Next: <topic>", its existing rationale, a button to the preset topic quiz, and "Take a timed exam" (`/quiz/start?mode=exam`). With no recommendation the heading is "Start with a short quiz". The mockup's "needs another look" is not used, because the first recommendation can also be a topic the user is good at.
- **Up to 4 further recommendations** follow as plain rows. Priority numbers and confidence labels are no longer shown; order already expresses them.
- **Domains** show exam weight, accuracy with a bar, and a link to the domain page. Domains without answers say "Not started".
- **Recent attempts:** the last 5, linked to their summaries. All other figures, including the trend, stay on `/progress`.

Next step, domain accuracy and attempts stream separately and fail separately, as today.

### 7. Question screens
- Radio buttons and checkboxes stay visible next to the letter. The mockup leaves them out, but they show whether one or several answers are expected.
- The action bar sticks to the bottom of the window but stays in the page flow, so it never covers content, also at 200% zoom.
- In a practice quiz it holds the verdict and "Next question"; focus still moves to the feedback after submitting.
- In an exam it says "Not saved yet" when the selection differs from what is stored, then "Saved".

### 8. Exam panel
- Time left, "N of M answered", the question numbers, "Finish exam".
- Each number states its status in its accessible name. Visually: answered is filled, current has a thick border, unsaved has a dot, unanswered is plain. Never color alone.
- Jumping uses the session hook's existing `goTo`, which keeps unsaved selections.
- The panel can be hidden with the same toggle; time and answered count then appear in the top bar. This is not remembered: an exam always opens with the panel visible. On small screens it is a menu, with time and count always visible.
- "Finish exam" opens a native `<dialog>` with the number of unanswered and unsaved questions. Focus starts on "Keep going". The automatic finish at zero never asks, and closes the dialog.

*Rejected:* saving all unsaved selections on finish. The owner decided that only the button saves.

### 9. Summary
Each question is a `<details>`: open when wrong or unanswered, folded when right. A result of 65 questions becomes a list of mistakes, with everything else one click away.

## Risks / Trade-offs

- [Large visual diff that tests cannot judge] → Group 1 delivers tokens and shells on real pages first. The orchestrator checks screenshots of every screen in light, dark and phone width after each group, and the owner tries the result before the merge.
- [Accessibility lost in the restyle] → Existing tests query by role and name and must keep passing; the contrast test is new.
- [Taste changes after the first version] → Expected. Tokens and three shells keep most changes to one or two files.

## Migration Plan

Work on branch `redesign-focus-ui`. No data changes. **Rollback:** revert the merge commit; a leftover `sidebar` cookie is harmless.
