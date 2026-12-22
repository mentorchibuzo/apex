## 1. Plan & architecture

- [x] 1.1 Write proposal (why/what/capabilities/impact)
- [x] 1.2 Write design: transport choice (mock → polling → optional Durable
      Objects), zero-new-libraries Phase 1, file structure, settings model,
      Phase-2 data model + APIs, phased rollout

## 2. Shared live libs

- [x] 2.1 `src/lib/live/mock-session.js` — mock members/activities/messages,
      check-in question, default settings
- [x] 2.2 `src/lib/live/activity.js` — `activityForPath(pathname)` for
      presence labels (Reading / AI Tutor / Quiz · CODE / Theory / …)
- [x] 2.3 `src/lib/live/transport.js` — transport adapter surface + MockTransport

## 3. Practice entry

- [x] 3.1 `LivePracticeCard` on `/practice`: Start a session / Join with code
      → `/practice/live`
- [x] 3.2 Hide app chrome (top bar + bottom tabs) on `/practice/live`

## 4. Session screen (mock)

- [x] 4.1 Meet-like shell: LIVE badge, elapsed timer, join-code chip,
      massive workspace (empty default), small side people panel, bottom control bar
- [x] 4.2 Mock people with live activity + points; activities rotate to
      preview presence updates
- [x] 4.3 Settings-gated chat panel (mock messages; composer follows `canChat`)
- [x] 4.4 Break blockout preview (workspace blocked + countdown)
- [x] 4.5 Compulsory check-in preview (full-screen lock, answer to unlock,
      +points on correct)
- [x] 4.6 Minimized floating dock preview (timer, avatars, expand, leave)
- [x] 4.7 Whiteboard as an optional add/remove workspace tool (empty by
      default; toolbar X removes it and re-adding starts blank;
      pen/eraser/5 colors/undo/clear, HiDPI canvas; survives break +
      minimize while open; local-only until Phase 2 sync)
- [x] 4.8 Backpack floating button in the workspace: draggable anywhere
      inside the workspace (tap still opens the fan); tap springs out 5
      glass tool circles on a wide arc (no overlap, outward labels) —
      whiteboard, note, resources, timer, tasks — with staggered overshoot
      animation; tool panels drag by their headers; Resources opens a
      small window that expands to a searchable list of the user's
      resources; empty workspace sits on a very subtle 22px grid mat
      (~5% opacity, texture only). Note and Tasks tools also expand to
      fill the workspace (header expand button, shrink returns to the
      draggable panel)
- [x] 4.9 Panel layering + expanded-fill + mobile declutter: interacting
      with a tool panel brings it to front (bounded z-order, backpack and
      break blockout stay above); expanded Resources fills the workspace
      edge-to-edge instead of a floating modal; on mobile the settings /
      check-in-preview / break buttons move into a More sheet and chrome
      tightens so the workspace takes the space (flush edge-to-edge on
      mobile: no side padding, square corners, all available width)
- [x] 4.10 Session lives in the root layout (`LiveSessionProvider`):
      leaving the session page auto-minimizes to a draggable floating
      dock that survives navigation site-wide (Meet-style); the Minimize
      button lands on `/practice` with the dock floating there; Expand
      returns to `/practice/live`, Leave ends from anywhere; mock
      transport gated on active so idle pages stay cheap. Presence
      persists in `sessionStorage` (survives reloads/remounts tab-to-tab
      within the tab; timer continues from `startedAt`) and
      auto-minimize is pathname-driven in the provider
- [x] 4.11 Time Share in the minimized dock: people stack removed,
      expand is icon-only (no text), Share icon (no text) opens a popup
      composer ("you are here" activity chip from the current path);
      sending posts a share card into group chat — tapping the card
      jumps the recipient to the sender's exact route

## 5. Verification

- [x] 5.1 `npm run build` passes (Next.js production build)
- [ ] 5.2 Manual smoke: Practice → Live card → session → chat toggle → break →
      check-in lock → minimize/expand → leave back to Practice
- [ ] 5.3 Re-run build after whiteboard + side people panel (deferred: user —
      builds crash the local machine; run `npm run build` on a healthier box)

## 6. Phase 2 (later change)

- [ ] 6.1 `/api/live/sessions*` routes + `live_sessions` / `live_presence` /
      `live_messages` / `live_checkins` / `live_checkin_answers`
- [ ] 6.2 PollingTransport wired into `LiveSessionShell` (replace MockTransport)
- [ ] 6.3 Session provider/dock already shipped in mock form (4.10);
      remaining Phase 2 work: `LiveActivityTracker` heartbeats
      path-derived activity into the real presence store
- [ ] 6.4 Check-in answers award via ledger (`live_checkin`, spend-only,
      unique per user per check-in); host-only phase/check-in triggers

## 7. Phase 3 (later change)

- [ ] 7.1 Material pull into the workspace (course/topic/material picker)
- [ ] 7.2 Optional Durable-Object WebSocket transport behind the same adapter
