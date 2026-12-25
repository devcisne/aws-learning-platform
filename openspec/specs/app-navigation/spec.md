# app-navigation Specification

## Purpose
A sidebar that leads to every topic and main page and shows how well the user does per topic. It can be hidden or folded so that reading stays undisturbed, and it is absent while a quiz or exam is running.

## Requirements

### Requirement: Sidebar
Every page of a signed-in user, except a running attempt, SHALL show a sidebar with links to the overview, quiz start and progress, every topic grouped under its exam domain in catalog order, the user's name, and logout. It SHALL mark the current page.

#### Scenario: Open a topic
- **WHEN** a user opens a topic from the sidebar
- **THEN** the topic page is shown and that topic is marked as current

#### Scenario: Domain without topics
- **WHEN** a domain has no topics
- **THEN** it is listed and says that there are none yet

#### Scenario: Finished attempt
- **WHEN** an attempt ends or a finished attempt is opened
- **THEN** the summary is shown with the sidebar

### Requirement: Topic accuracy in the sidebar
Next to each topic the sidebar SHALL show `round(correct / answered * 100)` over the user's answered questions in completed attempts of any mode, and nothing for a topic without answers.

#### Scenario: Practiced topic
- **WHEN** a user answered 8 questions of a topic in completed attempts, 5 of them correctly
- **THEN** the sidebar shows 63% next to that topic

#### Scenario: Accuracy cannot be computed
- **WHEN** computing the accuracy fails
- **THEN** all links remain usable and no numbers are shown

### Requirement: Collapsible sidebar
The user SHALL be able to hide and show the sidebar with one button that stays in the same place, and to fold and unfold each domain. Both choices SHALL be remembered in the browser. While hidden, the sidebar's links SHALL NOT be reachable by keyboard.

#### Scenario: Hidden sidebar is remembered
- **WHEN** a user hides the sidebar and opens another page or reloads
- **THEN** the page is shown without the sidebar from the start, with the button to show it

#### Scenario: Folded domain is remembered
- **WHEN** a user folds a domain and opens a topic of another domain
- **THEN** the folded domain is still folded

#### Scenario: Topic in a folded domain
- **WHEN** a user opens the page of a topic whose domain is folded
- **THEN** that domain is shown unfolded

#### Scenario: Unreadable preference
- **WHEN** the remembered preference is missing or malformed
- **THEN** the sidebar is shown with all domains unfolded

### Requirement: Navigation on small screens
Below 1024 px the sidebar SHALL be a menu that is closed when a page opens. Opening it SHALL NOT change the choice remembered for larger screens.

#### Scenario: Navigate on a phone
- **WHEN** a user opens the menu on a phone and picks a topic
- **THEN** the topic page is shown with the menu closed
