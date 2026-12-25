# Proposal

## Why

The app works, but the owner does not like how it looks and feels: a card inside a card on every page, small text, five accent colors and no lasting navigation. From three mockups he chose "Focus" (warm paper, large type, one thing at a time) and asked for a topic sidebar that can be collapsed. Doing this before the browser tests and the content work means both are built on screens we intend to keep.

## What Changes

- **New visual design** for every screen, light and dark, following `mockup.html` in this folder.
- **Sidebar** on every signed-in page except a running attempt: main links, topics grouped by exam domain, the user's accuracy per topic, name and logout. It replaces the bar at the top and the back links.
- **Collapsible sidebar.** One button hides or shows it, and each domain can be folded. Both choices are remembered. On a phone it is a menu.
- **Running practice quiz:** no sidebar, only the question, progress and a way to leave.
- **Running exam:** the left panel shows the time left and a numbered list of all questions, marked answered, unanswered, unsaved or current, to jump to any of them. It can be hidden; the time stays visible.
- **Finishing an exam asks for confirmation** and says how many questions are unanswered or unsaved. The button now sits next to the question numbers, and finishing cannot be undone.
- **Overview:** `/study` leads with the most useful next step. `/` goes there directly.
- **Results:** questions answered correctly are folded, so mistakes come first to the eye.

Answers are still stored only when "Save answer" (exam) or "Submit answer" is pressed.

Out of scope:
- The recommendation formula, scoring, timing, content and the database schema.
- A light/dark switch in the app (it follows the system, as today), keyboard shortcuts, animation beyond simple transitions.
- Automated browser tests, which are the next change.

## Capabilities

### New Capabilities

- `app-navigation`: the sidebar, what it shows, how it collapses, and where it is absent.

### Modified Capabilities

- `auth`: the user's name is not shown while an attempt is running.
- `study-content`: the domain list on the overview, with topics reachable from the sidebar.
- `progress-analytics`: what the overview shows.
- `recommendations`: the first recommendation leads the overview.
- `exam-simulation`: question list, unsaved marks and confirmation before finishing.
- `quiz-attempts`: folded correct answers in the summary.

## Impact

- **UI:** all pages and components in `src/app` and `src/components`.
- **Domain code:** one new read-only function, accuracy per topic, in `src/server/progress`.
- **Server Actions, DB / migrations, content files:** none.
- **Tooling:** none. No new dependency; two fonts change through `next/font`.
