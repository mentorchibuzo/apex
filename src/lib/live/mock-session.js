// Phase-1 mock data for Live Study Sessions. Phase 2 replaces this module's
// data source with /api/live/* responses — component shapes stay the same:
// member { id, name, email, activity:{kind,label}, points, isHost? }
// message { id, authorName, authorEmail, mine, kind:'text'|'share', text, share?{label,path} }

export const MOCK_SESSION = {
  title: 'Night Study — GSS 212',
  code: 'APEX-4721',
}

export const DEFAULT_LIVE_SETTINGS = {
  canChat: true,
  canFloat: true,
  breaksEnabled: true,
  checkinsEnabled: true,
  checkinPoints: 10,
}

export const MOCK_MEMBERS = [
  {
    id: 'mock-adaeze',
    name: 'Adaeze Okafor',
    email: 'adaeze.okafor@apex.local',
    activity: { kind: 'reading', label: 'Reading — GSS 212 · Ch. 3' },
    points: 340,
  },
  {
    id: 'mock-tunde',
    name: 'Tunde Bakare',
    email: 'tunde.bakare@apex.local',
    activity: { kind: 'quiz', label: 'Practice — Quiz · CO3' },
    points: 275,
  },
  {
    id: 'mock-chiamaka',
    name: 'Chiamaka Eze',
    email: 'chiamaka.eze@apex.local',
    activity: { kind: 'theory', label: 'Theory · CSC 308' },
    points: 410,
  },
  {
    id: 'mock-ibrahim',
    name: 'Ibrahim Musa',
    email: 'ibrahim.musa@apex.local',
    activity: { kind: 'ai', label: 'AI Tutor' },
    points: 130,
  },
  {
    id: 'mock-funmi',
    name: 'Funmi Adeyemi',
    email: 'funmi.adeyemi@apex.local',
    activity: { kind: 'flashcards', label: 'Flashcards · MTH 101' },
    points: 205,
  },
]

// Activities mock members "move through" while the demo session runs, so the
// people strip visibly updates like real presence will in Phase 2.
export const MOCK_ACTIVITY_POOL = [
  { kind: 'reading', label: 'Reading — GSS 212 · Ch. 3' },
  { kind: 'quiz', label: 'Practice — Quiz · CO3' },
  { kind: 'quiz', label: 'Practice — Quiz · CSC 308' },
  { kind: 'theory', label: 'Theory · GSS 212' },
  { kind: 'flashcards', label: 'Flashcards · BIO 101' },
  { kind: 'ai', label: 'AI Tutor' },
  { kind: 'reading', label: 'Reading — ENT 211 notes' },
  { kind: 'practice', label: 'Practice' },
  { kind: 'plan', label: 'Planning' },
  { kind: 'library', label: 'Library' },
]

export const MOCK_MESSAGES = [
  {
    id: 'seed-1',
    authorName: 'Adaeze Okafor',
    authorEmail: 'adaeze.okafor@apex.local',
    mine: false,
    kind: 'text',
    text: 'I\'m on GSS 212 chapter 3 — the covenant theology part is dense.',
  },
  {
    id: 'seed-2',
    authorName: 'Tunde Bakare',
    authorEmail: 'tunde.bakare@apex.local',
    mine: false,
    kind: 'text',
    text: 'CO3 quiz run done. Whoever set that question 7… respect.',
  },
  {
    id: 'seed-3',
    authorName: 'Chiamaka Eze',
    authorEmail: 'chiamaka.eze@apex.local',
    mine: false,
    kind: 'text',
    text: 'Staying for the check-in round. Need those points.',
  },
  {
    // Seeded Time Share card: tapping it in chat jumps you to Adaeze's spot.
    id: 'seed-share-1',
    authorName: 'Adaeze Okafor',
    authorEmail: 'adaeze.okafor@apex.local',
    mine: false,
    kind: 'share',
    text: 'Deep in chapter 3 — come see the covenant part with me.',
    share: { label: 'Reading — GSS 212 · Ch. 3', path: '/read' },
  },
]

// Occasional incoming lines (preview of realtime chat) — short and on-topic.
export const MOCK_INCOMING_LINES = [
  'Stuck on question 4 — anyone else?',
  'Water break after this topic, two minutes.',
  'That flashcards deck finally clicked.',
  'Moving into theory next. Wish me luck.',
  'How many topics left on your plan today?',
]

// Resources the (mock) user has access to — shown in the backpack
// Resources window. Phase 2 fills this from the user's real courses/library.
export const MOCK_RESOURCES = [
  { id: 'r-gss-quiz', title: 'GSS 212 — Past Questions', subtitle: 'Quiz bank · 120 questions', kind: 'quiz', href: '/courses/gss212/quiz' },
  { id: 'r-gss-read', title: 'GSS 212 — Philosophy Reading', subtitle: 'Reading · Chapter 3', kind: 'reading', href: '/read' },
  { id: 'r-csc-theory', title: 'CSC 308 — Theory Notes', subtitle: 'Theory · exam answers', kind: 'theory', href: '/courses/csc308/theory' },
  { id: 'r-co3-quiz', title: 'CO3 — Quiz Bank', subtitle: 'Practice · CO3 topics', kind: 'quiz', href: '/courses/co3/quiz' },
  { id: 'r-mth-cards', title: 'MTH 101 — Flashcards', subtitle: 'Flashcards · term deck', kind: 'flashcards', href: '/courses/mth101/flashcards' },
  { id: 'r-ent-lib', title: 'ENT 211 — Lecture Slides', subtitle: 'Library · PDF material', kind: 'library', href: '/folders' },
]

export const MOCK_CHECKIN = {
  stem: 'Which organelle produces most of the cell\'s ATP?',
  options: ['Nucleus', 'Ribosome', 'Mitochondrion', 'Golgi apparatus'],
  answerIndex: 2,
  points: 10,
}
