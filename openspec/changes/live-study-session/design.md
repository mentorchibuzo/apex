## Context

Practice (`src/app/practice/page.js`) is a static picker: Quiz / Flashcards /
Theory gradient cards + Rankings, `max-w-md`, bottom-tab chrome. There is
already a live pattern in the app: group meetings (`group_meetings`) with chat
+ voice notes in `group_live_messages`, rendered by
`src/components/LiveRoom.jsx`, polled every 4s from
`/api/spaces/[id]/live/route.js` (JWT bearer, membership check, `since=` cursor).
Firebase (`src/lib/firebase.js`) is Auth + Analytics only — no Firestore
listeners anywhere. Points/coins flow through one ledger
(`src/lib/ledger.js` `appendTx`; balances are sums, never set directly). The
app deploys as Next.js 15 on Cloudflare Workers via OpenNext (`cf:deploy`) —
no long-lived Node server, so classic Socket.IO cannot run.

## Goals / Non-Goals

**Goals:**
- A Live entry in Practice (start or join with code) that opens a Meet-like
  session screen where the **workspace is massive and empty by design** and
  people occupy only a small side panel.
- Presence that answers "where are they, what are they doing" — name, current
  activity (Reading / Quiz · CO3 / Theory / AI Tutor / Flashcards), points.
- A minimizable, floating session dock so users can navigate the whole site
  (material pull / browsing) while the session keeps running.
- Host settings that gate features (chat on/off, floating allowed, breaks,
  check-in cadence + points); server-enforced from Phase 2.
- Break blockouts (workspace blocked, countdown) and compulsory check-in
  questions (whole-screen lock, must answer, points for correct).
- UI built once against a transport adapter, so going real later changes the
  adapter, not the components.

**Non-Goals:**
- Voice/video calls, screen share, recording (avatars + status only).
- Collaborating inside the workspace in Phase 1 — it stays empty; material
  pull (bringing a course/topic/material into the workspace) is Phase 3.
- Public discovery of open rooms; sessions are invite/code only.
- Replacing group meetings/LiveRoom — separate feature, shared pattern.

## Decisions

### Realtime transport — poll now, WebSockets later, behind one adapter

- **Phase 1: `MockTransport`** (local state in `src/lib/live/mock-session.js`).
  Mock members, rotating activities, local chat, local break/check-in state.
  Zero backend, zero new deps — this is what ships now.
- **Phase 2: `PollingTransport`** over Mongo, copying the proven group-live
  pattern: one `GET /api/live/sessions/[id]/state?since=` poll (≈3–4s) returns
  presence snapshot + new messages + phase/check-in changes; writes are normal
  authenticated POSTs. Presence = heartbeat writes (≤15s) with `lastSeenAt`;
  stale >45s ⇒ offline. Fits Workers/OpenNext today, no new infra.
- **Phase 3 (only if latency/scale demands): `WebSocketTransport`** via a
  Cloudflare Durable Object per session (native `WebSocket`, no library),
  with Mongo still the source of truth for messages/points/history.
- **Rejected:** Socket.IO (needs a persistent Node server — not on Workers);
  Pusher/Ably (new vendor + keys + per-message cost for a polling-sufficient
  workload); Firestore listeners (second identity/permissions system next to
  Mongo users; Auth is already Firebase but data is not).
- The adapter surface is small and UI-facing:
  `{ subscribe(sessionId, onState), sendMessage(sessionId, msg),
     heartbeat(sessionId, {activity, points}), setPhase(sessionId, phase),
     startCheckin(sessionId, question), answerCheckin(sessionId, checkinId, choice),
     leave(sessionId) }`.
  Components consume state + these verbs; swapping transports is a provider
  change in `LiveSessionShell`.

### Libraries — install nothing in Phase 1

| Need | Choice | Why |
| --- | --- | --- |
| Icons | `lucide-react` (already used) | Meet-style controls; consistent with Practice cards |
| Motion | CSS transitions (Tailwind) | Overlays/dock are simple fades/slides; `motion` stays available if needed |
| Avatars | `@/components/UserAvatar` (already) | Dice/initials avatars + role ticks free |
| Toasts | `sonner` (already) | Check-in/break feedback |
| Dragging (floating dock) | hand-rolled pointer-events hook (Phase 2) | Avoids `react-draggable` weight + mobile touch quirks; dock only needs clamp-to-viewport |
| Dates/timers | native `Date`/intervals | Elapsed + break countdown are trivial |

### File / library structure

```
src/lib/live/
  mock-session.js     Phase-1 data: mock members, activities, messages,
                      check-in question, default settings
  activity.js         activityForPath(pathname) -> {kind,label}
                      (/read Reading, /alex AI Tutor, quiz/theory/flashcards…)
  transport.js        adapter interface + MockTransport (Phase 2 adds Polling)
src/components/live/
  LivePracticeCard.jsx    Practice entry: Start / Join-with-code -> /practice/live
  LiveSessionShell.jsx    session screen state machine:
                          phase focus|break|checkin, minimized, chat open,
                          settings, elapsed timer, mock activity rotation
  PeoplePanel.jsx         side member panel: rect cards (avatar, name, status, points)
  Whiteboard.jsx          optional workspace tool: add/remove via backpack, pen/eraser/colors/undo/clear (local Phase 1)
  Backpack.jsx            floating glass FAB; spring fan-out of 5 tool circles (board/note/resources/timer/tasks)
  NoteTool.jsx            backpack note panel (text kept in shell state)
  TimerTool.jsx           backpack focus timer (15/25/45 presets, local)
  TasksTool.jsx           backpack session checklist (local)
  ResourcesWindow.jsx     small resources card -> expandable searchable window, rows deep-link to app sections
  LiveChatPanel.jsx       settings-gated mock chat
  BreakOverlay.jsx        workspace blockout + countdown (focus resumes after)
  QuestionCheckinOverlay.jsx  full-screen lock: answer to continue, +points
  LiveFloatingDock.jsx    minimized dock (timer, stacked avatars, expand/leave)
src/app/practice/live/
  page.js                 thin server wrapper -> <LiveSessionShell code={…}/>
```

Route note: `/practice/live` sits under the static `practice` segment, so it
never collides with the `/[course]/[topic]` catchers. `NavWrapper` hides top
bar + bottom tabs there (immersive, like `/read`, `/dm/[id]`).

### Layout — massive workspace, little people

- Full-viewport (`h-dvh`) column: slim header (LIVE badge, title, elapsed
  timer, join-code chip) · a content row with **workspace `flex-1`** (empty
  by default; the whiteboard is an optional tool the user adds from the
  empty-state "Add whiteboard" button and removes via the board toolbar's
  X — pen/eraser/colors/undo/clear, HiDPI canvas, strokes kept as data so
  Phase 2 can sync them; local-only in Phase 1; removing and re-adding
  starts a blank board, while break/minimize preserve the drawing. Tools
  are added from a floating **backpack** button (bottom-right of the
  workspace, pointer-draggable anywhere inside it, clamped; tap vs drag
  distinguished by movement): tap springs out 5 glass tool circles on a
  wide computed arc (140px radius, equal 22.5° steps, centers ~55px
  apart, faint dotted guide on the arc; labels pushed radially
  outward so icons/text never overlap) — whiteboard, note, resources,
  timer, tasks — toggling panels inside the workspace. Tool panels are
  drag-by-header floating windows (`useDraggable`). The empty workspace
  background is a very subtle 22px grid mat (~5% opacity — texture only,
  almost unnoticeable) and a **small
  people panel by the side** (rectangular member cards stacked vertically:
  avatar + online dot, name, one-line live status with kind icon, points
  chip; self first, ring-highlighted, "You" tag) · Meet-style bottom
  control bar. On md+ the panel is a persistent right column; on phones it
  is a slide-over drawer (backdrop tap / People button toggles) so the
  workspace stays massive.
- People never become big tiles or a bottom strip: the side panel owns the
  members, the workspace owns the screen.
- Panel layering: tool panels carry z from a bounded order array (last
  interacted = front, z 2–5; backpack fan 30, break blockout 35, expanded
  tools (resources, note, tasks) 40). Any pointer interaction raises the panel.
  Expanded tools fill the workspace edge-to-edge (no modal/backdrop).
- Mobile chrome is decluttered so the workspace dominates: essential
  controls only (mic, chat, people, more, minimize, leave — smaller
  44px buttons, tighter padding); break / check-in preview / settings move
  into a "more" sheet on phones, full buttons remain on md+. The workspace
  itself runs flush edge-to-edge on mobile (no side padding, square
  corners, top/bottom borders only — using all available width); the
  inset rounded card returns on sm+.
- The session lives in `LiveSessionProvider` (root layout), not the page
  — the Meet model: leaving `/practice/live` (back/tab-switch/deep link)
  auto-minimizes into a draggable floating dock that persists across the
  whole site (timer + members, Expand returns to the session page, Leave
  ends from anywhere; Leave-on-page sets active=false synchronously so
  unmount cleanup doesn't resurrect it). Mock   transport is gated on
  `active` so idle pages cost nothing. Session presence
  (`active/minimized/code/startedAt`) also mirrors to `sessionStorage`
  and restores on mount — memory-only state died on reloads/hard
  navigations/layout remounts; elapsed derives from `startedAt`.
  Auto-minimize is pathname-driven in the provider (any non-session
  route while active), with the page-unmount cleanup as backup.
- The dock is icon-only: timer, **Time Share**, expand, leave (no people
  stack, no text buttons). Time Share opens a popup composer anchored to
  the dock showing "you are here" (path → activity label via
  `activityForPath`); sending posts a `kind:'share'` chat message carrying
  `{label, path}`. In chat it renders as a tappable location card — tap
  navigates the recipient to the sender's exact route (their session
  auto-minimizes to the dock there). Phase 2: share path/label from the
  member's real presence heartbeat. (Native OS/browser PiP — Meet
  mobile's bubble — would be a Phase 3 extra; the in-app dock is the web
  equivalent within Apex.)
- Minimized: workspace/panel/controls collapse; the floating dock (fixed,
  bottom-right above safe-area/nav) carries timer + avatars + Expand/Leave.
  Break blocks only the workspace; a check-in locks **everything** (incl.
  controls) until answered.
- Chat opens as an in-session side/bottom panel (never a route change) so the
  workspace keeps its size; disabled state explains itself when the host
  turns chat off in settings.

### Settings model (host-owned, Phase 2 server-enforced)

```js
settings = {
  canChat: true,          // realtime text chat allowed
  canFloat: true,         // members may minimize into the floating dock
  breaksEnabled: true,    // host may start break phases
  checkinsEnabled: true,  // compulsory questions may lock the screen
  checkinPoints: 10,      // awarded per correct check-in answer
  workspaceLocked: false, // reserved: material-pull lock (Phase 3)
}
```

### Data model (Phase 2, Mongo — mirrors group-live naming)

- `live_sessions` `{ _id, code, hostEmail, title, courseCode?, topic?,
   status: 'live'|'ended', phase: 'focus'|'break'|'checkin', phaseEndsAt?,
   settings, currentCheckinId?, createdAt, endsAt? }`
- `live_presence` `{ sessionId, email, name, activity:{kind,label,path},
   points, isHost, lastSeenAt }` — unique `(sessionId,email)`, heartbeat upsert.
- `live_messages` `{ sessionId, authorEmail, authorName, kind:'text'|'audio'|'system',
   text, audioUrl?, createdAt }` (shape mirrors `group_live_messages`).
- `live_checkins` `{ sessionId, question:{stem,options,answerIndex,points},
   status:'open'|'done', createdAt, endsAt }`
- `live_checkin_answers` `{ checkinId, sessionId, email, selectedIndex, correct,
   pointsAwarded }` — unique `(checkinId,email)`; on first correct answer,
  `appendTx({type:'live_checkin', to:email, amount:points, withdrawable:false,
  meta:{sessionId, checkinId}})` — spend-only like streak gifts, never farmable
  twice for the same check-in.

### APIs (Phase 2)

`POST /api/live/sessions` (create, returns code) · `GET /api/live/sessions?code=`
(join lookup) · `POST …/[id]/join` · `POST …/[id]/presence` (heartbeat +
activity) · `GET …/[id]/state?since=` (one poll: presence + messages + phase) ·
`POST …/[id]/messages` · `POST …/[id]/phase` (host: focus/break) ·
`POST …/[id]/checkins` (host) · `POST …/[id]/checkins/[cid]/answer`.
All JWT bearer + membership, same as `/api/spaces/[id]/live`.

### Activity tracking (Phase 2)

A layout-mounted `<LiveActivityTracker/>` watches `usePathname()` and maps it
via `activityForPath()` (Phase 1 ships the pure function + tests-by-eye):
`/alex` → AI Tutor · `/read…` → Reading · `/courses/<code>/quiz` → Practice ·
Quiz · `<CODE>` · `…/theory` → Theory · `<CODE>` · `…/flashcards` → Flashcards ·
`…` · `/practice` → Practice · `/plan…` → Planning · else the section name.
The root-layout session provider keeps the floating dock alive across
navigation and heartbeats `{activity, points}` while a session is active.

## Phases

1. **Now (this change):** plan/architecture (this folder), Practice Live card,
   session screen (massive workspace with optional whiteboard tool + small side people panel + mock users),
   mock chat/settings toggles, break blockout preview, check-in lock preview,
   minimized dock preview. Build must pass; no backend touched.
2. **Real sessions:** API + collections above, PollingTransport, root-layout
   floating dock + activity tracker, ledger-backed check-in points, host
   controls (start break/check-in for everyone, end session), join-by-code.
3. **Workspace material pull:** pull a course/topic/material (quiz, theory,
   reading, PDF) into the shared workspace slot; optional Durable-Object
   WebSocket transport if polling latency/presence feels laggy at scale.

## Risks / Trade-offs

- Polling latency (3–4s) for chat/presence — accepted (group live already
  ships it); adapter keeps the door open to WebSockets.
- Compulsory locks can annoy/abuse (host spam) — Phase 2: host-only triggers,
  min interval between check-ins, points capped by the unique-answer guard.
- Minimized dock over app UI — z-index/safe-area care; never covers the bottom
  tab bar's tap targets except its own compact card.
- Mock-before-real drift — components only talk to the transport adapter and
  `mock-session.js`, so Phase 2 swaps data sources, not screens.
