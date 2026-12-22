## ADDED Requirements

### Requirement: Live entry from Practice
The system SHALL show a Live section on `/practice` alongside Quiz /
Flashcards / Theory, allowing the user to start a session or join one with a
code, both landing on the session screen at `/practice/live`.

#### Scenario: Start a session
- **WHEN** user taps Start on the Live card
- **THEN** the session screen opens with the user as host and mock/real
  members present in the side people panel.

#### Scenario: Join with a code
- **WHEN** user enters a code in the Live card join field and submits
- **THEN** the session screen opens showing that code in its header chip.

### Requirement: Massive workspace, small people
The session screen SHALL give the workspace the large majority of the screen
(empty until the user adds a tool such as the whiteboard) and SHALL render people only in a small panel by the
side — rectangular member cards showing avatar, name, current activity
status, and points. On wider screens the panel is a persistent side column;
on phones it opens as a slide-over drawer.

#### Scenario: Open a session
- **WHEN** user enters a live session
- **THEN** the empty workspace dominates the screen and members appear as
  stacked rectangular cards in the side panel, self first.

### Requirement: Session whiteboard
The whiteboard SHALL be an optional workspace tool: the workspace starts
empty, the user adds the board when they want it and removes it when done.
While open, the user can draw with pen (color choices), eraser, undo, and
clear. Drawings SHALL survive break blockouts and minimize/restore while
the board is open; removing and re-adding starts a blank board. (Phase 1
local-only; Phase 2 syncs strokes to all members.)

#### Scenario: Add and remove the board
- **WHEN** user opens the backpack and taps the Whiteboard tool
- **THEN** the whiteboard appears; **WHEN** user taps the board toolbar's
  remove (X) button (or toggles the tool off in the backpack), the workspace
  returns to empty, and adding the board again later starts blank.

#### Scenario: Draw on the board
- **WHEN** user drags on the whiteboard with the pen
- **THEN** a stroke in the selected color appears and undo removes the last
  stroke.

#### Scenario: Break over a drawing
- **WHEN** a break blockout covers the workspace and ends
- **THEN** the previous drawing is still on the board.

### Requirement: Backpack tools
The workspace SHALL have a floating backpack button that the user can drag
anywhere inside the workspace. Clicking it SHALL smoothly fan out five
circular tool buttons (whiteboard, note, resources, timer, tasks) in a wide
arc with no overlapping icons or labels, each toggling its tool inside the
workspace; tool panels SHALL be movable by dragging their headers, and
interacting with a panel SHALL bring it to the front above the other
panels. Expanding a tool (e.g. Resources) SHALL fill the workspace
naturally edge-to-edge. On mobile, secondary controls (session settings,
check-in preview, start break) SHALL NOT occupy the main control bar —
they live in a secondary "more" sheet so essentials and the workspace get
the space. The
Resources tool SHALL open a small window listing resources the user has
access to, expandable to a larger searchable window; selecting a resource
opens it in the app. The empty workspace SHALL show a subtle small grid.

#### Scenario: Open the backpack
- **WHEN** user clicks the backpack button
- **THEN** five tool circles spring out in an arc with labels, and clicking
  the workspace dismisses them.

#### Scenario: Expand resources
- **WHEN** the user expands the resources window from the backpack
- **THEN** a larger searchable window lists all their resources, and
  selecting one navigates to it while the session keeps running.

### Requirement: Live presence status
Each member card SHALL show what that member is currently doing (kind +
label, e.g. "Reading — GSS 212 · Ch. 3", "Practice — Quiz · CO3", "AI Tutor")
and the session SHALL update these statuses as members move around the site.

#### Scenario: Member switches activity
- **WHEN** a member moves from Reading to a CO3 quiz
- **THEN** their card status updates to the quiz activity without leaving the
  session.

### Requirement: Floating minimized session
The session SHALL be minimizable into a floating dock (timer, time-share,
expand, leave — icon-only, no people stack or text buttons) so the user
can keep navigating the site while staying in session. The dock's Time
Share control SHALL open a composer showing where the user currently is;
sending SHALL post a share card into the session chat, and tapping that
card SHALL take the recipient to the sender's exact spot in the app.

#### Scenario: Minimize during a session
- **WHEN** user minimizes the session
- **THEN** a floating dock remains visible with the running timer and live
  member count, and expanding restores the full session screen.

#### Scenario: Navigate away mid-session
- **WHEN** user leaves the session page without ending the session (back
  button, tab switch, deep link)
- **THEN** the session auto-minimizes to the floating dock and keeps
  running over the destination page — the dock is draggable, Expand
  returns to the session page, and Leave ends the session from anywhere
  without disconnecting on navigation.

### Requirement: Settings-gated chat
Host settings SHALL decide whether realtime chat is allowed; when chat is
off, the composer is disabled with a visible reason, and when on, members
can send messages to the session.

#### Scenario: Chat turned off by host
- **WHEN** the host disables chat in session settings
- **THEN** members see chat as read-only with a "chat is off" note and cannot
  send.

### Requirement: Break blockouts
A break phase SHALL block the workspace (not the controls) with a visible
countdown until focus resumes.

#### Scenario: Start a break
- **WHEN** a break starts
- **THEN** the workspace is covered by a break blockout showing time
  remaining, and the session returns to focus when the break ends.

### Requirement: Compulsory check-in questions
A check-in SHALL lock the entire session screen until the user answers; a
correct answer SHALL award the configured points in the session, and an
incorrect answer SHALL unlock after showing the correct answer.

#### Scenario: Check-in locks the screen
- **WHEN** a check-in question is triggered
- **THEN** no session control is reachable until the user picks an answer.

#### Scenario: Correct answer earns points
- **WHEN** the user answers a check-in correctly
- **THEN** the session unlocks and the configured points are added to the
  user's session points (Phase 2: also credited via the coin ledger).
