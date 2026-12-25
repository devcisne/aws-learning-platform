# Spec Delta

## ADDED Requirements

### Requirement: Exam question list
A running exam SHALL show a numbered list of all its questions, each marked as answered, unanswered, or having an unsaved selection, with the current one highlighted, never by color alone. Choosing a number SHALL open that question and keep unsaved selections. The list can be hidden; the time left and the number of answered questions SHALL stay visible.

#### Scenario: Jump to a question
- **WHEN** a user selects an option without saving and chooses another question's number
- **THEN** that question opens, the first one is marked as unsaved, and its selection is still there on return

#### Scenario: Unsaved selection is not an answer
- **WHEN** a question has a selection that was never saved
- **THEN** it does not count as answered and the page says that it is not saved

#### Scenario: Hidden list
- **WHEN** a user hides the question list
- **THEN** the time left and the answered count are still shown

### Requirement: Confirm finishing an exam
When a user finishes an exam, the page SHALL ask for confirmation and state how many questions are unanswered and how many have unsaved selections. Automatic finishing when time runs out SHALL NOT ask.

#### Scenario: Cancel
- **WHEN** a user chooses to finish and then to keep going
- **THEN** the exam continues and nothing is stored or lost

#### Scenario: Confirm
- **WHEN** a user confirms finishing with unanswered questions
- **THEN** the exam is finished and unsaved selections are not stored

#### Scenario: Time runs out while asking
- **WHEN** the countdown reaches zero while the confirmation is open
- **THEN** the exam is finished as expired and the summary is shown
