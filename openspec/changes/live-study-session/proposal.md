## Why

Solo practice has no accountability or company: students drift, and there is no
shared "we are studying now" moment. A live study session — a Google-Meet-style
room with a massive workspace (empty until you add tools like a whiteboard) for your own work, a small panel of people by the side,
live status ("Ada is reading GSS 212 · Ch. 3", "Tunde is in a CO3 quiz"), a
settings-gated chat, scheduled break blockouts, and compulsory check-in
questions that lock the screen until answered (points on correct answers) —
turns Practice from a solitary picker into a place you show up to, together.

## What Changes

- Practice gets a **Live** card (alongside Quiz / Flashcards / Theory) to start
  a session or join one with a code.
- New session screen at `/practice/live`: Meet-like chrome (LIVE badge, elapsed
  timer, join code, bottom control bar), a **massive workspace** as the
  main area, and a **small side panel of people** (rectangular member cards:
  avatar, name, live activity status, points)
  — people stay little so the workspace owns the screen.
- A session can be **minimized into a floating dock** so the user keeps
  browsing the site (read/quiz/theory/AI) while staying in session; the dock
  shows timer + members and expands back. Phase 1 ships this inside the
  session page; Phase 2 mounts it in the root layout so it survives navigation.
- **Presence/activity**: each member broadcasts what they are doing, derived
  from their path (`/read` → Reading, quiz → Practice · CO3, `/alex` → AI
  Tutor…). Mock members rotate activity in Phase 1 to preview it.
- **Settings-gated chat**: host settings decide what is allowed (chat, floating,
  check-ins, breaks). When chat is off, the composer disables with a reason.
- **Break blockouts**: host (preview button in Phase 1) starts a break phase —
  the workspace is blocked with a countdown until focus resumes.
- **Compulsory check-in questions**: a check-in locks the whole session screen;
  everyone must answer before continuing. Correct answers award points in the
  session (Phase 2: via the existing coin ledger, `live_checkin`).
- Phase 1 is **UI + mock transport only** — mock users, local state, no backend,
  no new dependencies. Real transport/calendars are later phases (see design.md).

## Capabilities

### New Capabilities

- `live-study-session`: start/join a live room from Practice; massive-workspace
  Meet-like session screen; small side people panel with live activity + points;
  floating minimized dock; settings-gated chat; break phases; compulsory
  check-in questions with point awards.
- `live-session-transport`: a small transport adapter (`mock` now, `polling`
  over Mongo next, `websocket` via Cloudflare Durable Objects later) so UI
  components never change when the realtime backend does.

### Modified Capabilities

- None. Practice keeps its Quiz/Flashcards/Theory pickers untouched; the Live
  card links to the new `/practice/live` route. Group live rooms
  (`LiveRoom.jsx`, `/api/spaces/[id]/live`) are not changed — the polling
  pattern there is the template for Phase 2.

## Impact

- Phase 1 (this change): `src/app/practice/page.js` (Live card),
  `src/app/practice/live/page.js` (session route), new
  `src/components/live/*`, new `src/lib/live/*`; `NavWrapper` hides app chrome
  on `/practice/live` (immersive, like `/read` and `/dm/*`).
- Phase 2 (later): `src/app/api/live/*` routes + Mongo collections
  `live_sessions`, `live_presence`, `live_messages`, `live_checkins`,
  `live_checkin_answers`; floating dock provider mounted in the root layout;
  activity tracker broadcasting path → activity; ledger award on check-ins.
- No new libraries in Phase 1. Socket.IO is rejected (no long-lived server on
  Cloudflare Workers/OpenNext); Pusher/Ably/Firestore are rejected for now
  (extra vendor/keys, duplicate identity vs Mongo users) — see design.md.
- Out of scope: real voice/video calls (this is a study room, not a call —
  avatars + status only), screen sharing, recording, calendar invites,
  public/open rooms (join by code + invite list only).
