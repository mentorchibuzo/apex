# Apex

**Study smarter. Master your exams.**

Apex is a full-stack study platform for Nigerian university students. Courses are organized by curriculum (CCMAS) topics with timed past-question quizzes, theory practice, lecture videos, books and audio — plus **Alex**, an AI study companion that doesn't just chat: it generates interactive components (semester roadmaps, exam key-dates calendars, guided lessons) from the actual course bank, progressively, on demand. Students can also become **contributors** and complete real content-gap tasks for points.

Live app: https://apex-tau-gules.vercel.app

## Highlights

- **Course plans** — topics with Videos / Audio / PDFs / Notes tabs, progress tracking, and generated audio from notes (browser text-to-speech)
- **Timed exam practice** — real past questions in a timer quiz, instant scoring; theory answers scored by keywords with optional LLM grading
- **Alex, the AI tutor** — hybrid by design: a deterministic rule engine (quizzes, roadmaps, key dates, answer checking — works with no AI key) in front of an OpenRouter tool-calling agent grounded in the bank (search, topic content, predictions, todos, saved plans). Structured replies render through a server-validated block registry. A dedicated predictor (`src/lib/predictor.js`) powers likely-exam-question packs in chat and via `GET /api/predict`
- **My Files** — personal library with folders, uploads, scan-to-note (on-device OCR), live lecture transcription, and offline pinning with snapshot fallback
- **Apex Contributors** — a contribution marketplace: apply, claim tasks auto-generated from real bank gaps (missing PDFs, past questions, videos, notes), submit through the existing review pipeline, earn points and climb the leaderboard, with a GitHub-style activity graph
- **Admin analytics** — full-width PC dashboards: traffic, signups, content demand (including zero-result searches = content gaps) and stability telemetry
- **PWA** — installable, service worker, offline folder snapshots

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, Tailwind CSS 4, Radix/shadcn primitives |
| Backend | Next.js route handlers, MongoDB (official driver, no ORM) |
| Auth | JWT sessions (server-verified on every API call), passwordless email sign-in |
| AI | OpenRouter (Gemini) function-calling + deterministic rule engine fallback |
| Media | Cloudinary uploads, YouTube embeds, on-device OCR (Tesseract.js) |
| Email | Brevo → Resend → Gmail SMTP fallback chain |
| Push | Web Push (VAPID) |
| Hosting | Vercel (primary); Cloudflare Workers via OpenNext config included |

## Architecture

```
Browser (React) ──> Next.js route handlers ──> MongoDB
                         │
                         ├─ Rule engine — quizzes, roadmaps, key dates (no model needed)
                         ├─ AI agent — OpenRouter tool-calling, grounded in the bank
                         └─ Block registry — guided_step · roadmap · key_dates
                              (server-sanitized payloads, client-rendered components)
```

**Contributor flow:** gaps are computed from `curriculum_topics` × materials/questions/readings per course → tasks → claim → submit via the normal contribute/review pipeline → points + leaderboard.

**Auth model:** the JWT lives in the client session; every API route verifies it server-side (`src/lib/auth-server.js`, e.g. `requireAdmin` for admin APIs).

## Getting started

Prerequisites: Node.js 20+ and a MongoDB instance (Atlas free tier works).

```bash
git clone https://github.com/kenmentor/apex.git apex
cd apex
npm install
cp .env.example .env   # fill in the required variables below
npm run dev            # http://localhost:3000
```

Verify database connectivity anytime with:

```bash
npm run db:test
```

A fresh database starts empty — run a seed script (see below) or add courses/content through the contributor and admin flows.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | ✅ | MongoDB connection string |
| `JWT_API_KEY` | ✅ | Secret used to sign/verify session tokens |
| `OPENROUTER_API_KEY` | — | Enables Alex's AI tools; without it Alex falls back to the rule engine |
| `OPENROUTER_MODEL` | — | Defaults to `google/gemini-2.5-flash-lite` (tool-capable text model) |
| `CLOUDINARY_*` | — | Upload storage (cloud name, key, secret) |
| `BREVO_API_KEY` / `RESEND_API_KEY` | — | Email delivery for sign-in codes (Gmail SMTP via `EMAIL`/`EMAIL_PASS` also supported) |
| `SENDER_EMAIL`, `SENDER_NAME` | — | From identity for transactional email |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | — | Web Push |
| `FRONTEND_URL` | — | Public base URL used in email links |
| `NEXT_PUBLIC_WHISPER_URL` | — | Live lecture transcription worker (optional) |
| `ADMIN_SECRET_KEY` | — | Optional admin bootstrap secret |

## NPM scripts

| Script | What it does |
|---|---|
| `dev` / `build` / `start` | Standard Next.js |
| `cf:build` / `cf:preview` / `cf:deploy` | Cloudflare Workers (OpenNext) |
| `seed:cos-csc`, `seed:gss212`, `seed:all` | Seed course questions/videos |
| `seed:theory`, `seed:plan`, `seed:ccmas` | Seed theory references, plans and CCMAS curriculum |
| `db:test`, `db:query`, `db:indexes` | DB connectivity check, quick peek, ensure search indexes |
| `db:promote` | Grant admin to a user (edit the email in the script first) |

## Project structure

```
src/
├── app/
│   ├── api/              # Route handlers: chat, contributors, library, analytics, auth, …
│   ├── [course]/         # Centralized course page (/cos201 → full plan view)
│   ├── courses/[code]/   # Course detail, quiz and theory pages
│   ├── alex/             # AI tutor (full-page chat)
│   ├── contributors/     # Apex Contributors marketplace
│   ├── contribute/       # Contributor submission workspace
│   ├── folders/          # My Files library
│   ├── admin/            # Admin hub + analytics dashboards
│   └── …                 # practice, plan, search, profile, wallet, settings
├── components/
│   ├── apex-blocks/      # Generated-component registry (GuidedStep, Roadmap, KeyDates)
│   └── …                 # AlexChat, CoursePlanView, ContributeAdd, UI primitives
└── lib/
    ├── db.js             # Mongo connection + getCollection()
    ├── auth*.js          # Client session + server JWT verification/roles
    ├── contributor-tasks.js  # Gap-based task generation + points rules
    └── …
```

## Conventions

- Course codes are normalized to `XXX NNN` form (e.g. `CSC 282`) — see `normalizeCourse()` in `src/app/api/chat/route.js` and `src/app/api/course-content/route.js`.
- API routes live in `src/app/api/<name>/route.js` and read collections via `getCollection()` from `@/lib/db`.
- Chat blocks are a strict contract: a new block type needs a server-side sanitizer in the chat route **and** a renderer in `src/components/apex-blocks/` — nothing unvalidated reaches the client.
- Path alias `@/*` → `./src/*` (see `jsconfig.json`). Data goes in `data/`, one-off scripts in `scripts/`.

## Engineering highlights

The codebase (124 API routes, 348 source files, 60+ collections) is built as cooperating subsystems, each with its own edge cases handled deliberately:

- **Curriculum engine** — centralized course slugs resolve to full plan views; one aggregation endpoint joins topics, videos, readings, theory references and approved uploads with review-status filtering, and unmatched uploads still surface in per-kind "All" blocks instead of being orphaned
- **Assessment** — shared quiz formats across the timed modal, a games suite (sprint/blitz/boss/cloze/typing) and races; theory scoring persisted per criterion (keyword + LLM scores); anti-farm guards on competitive surfaces
- **Library sync** — ancestor-chain permission resolution for shared folders; SHA-256 content dedupe across users; IndexedDB offline outbox with reconnect flush; pinned files and snapshot fallback — with expired sessions reported as expired, never as offline
- **Capture pipelines** — live lecture transcription keeps its transcript in a separate block because the rich-text editor drops foreign markers mid-session; scan-to-note OCR runs on-device with confidence gating so low-quality scans warn instead of corrupting notes
- **Analytics loop** — session/event telemetry and zero-result search mining feed the same gap signals that generate contributor tasks: measurement drives contribution
- **Resilience by default** — email falls through Brevo → Resend → Gmail SMTP; Alex falls through tools → markers → deterministic rules; uploads run in the background while students keep browsing

## Deployment

- **Vercel (primary):** push to `main` — Vercel builds and deploys automatically.
- **Cloudflare Workers (alternative):** `npm run cf:deploy` (OpenNext, see `wrangler.jsonc`).

## MVP notes

Deliberate pilot-phase trade-offs, tracked for hardening before wider rollout:

- Contributor applications are **auto-accepted** during the pilot; the full admin approval flow (`/admin/requests`) already exists and can be re-enabled per cohort.
- Sign-in is **passwordless email** (MVP) — sessions are JWTs enforced server-side, but identity proofing is intentionally light for now.
- **Exam dates are not yet synced** from school timetables: Alex's key-dates calendar shows the semester rhythm in relative weeks (Week 1 start → Week 6 checkpoint → Week 10 revision → exams), ready to carry real dates when the timetable source lands.
- AI features degrade gracefully: without `OPENROUTER_API_KEY`, Alex still handles quizzes, roadmaps, key dates, todos and answer checking from the bank.
