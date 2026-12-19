import { getCollection } from '@/lib/db'
import { effectiveTopics } from '@/lib/curriculum'

// Tasks are generated from real gaps in the bank, at topic level: a topic
// with no PDF, no video, no notes or no past questions becomes a specific,
// claimable task ("Add a video for ‹topic›") that deep-links straight
// into that topic's contributor sheet. Course-level tasks remain only
// where the gap is genuinely course-wide (audiobooks, verification).
// Nothing here is invented — every count is live.
export const TASK_TYPES = {
  missing_resources: { label: 'PDF needed', tab: 'pdf' },
  past_questions: { label: 'Past questions', tab: null },
  video_resources: { label: 'Video lessons', tab: 'video' },
  audio_resources: { label: 'Audiobooks', tab: 'audio' },
  topic_completion: { label: 'Topic notes', tab: 'text' },
  improve_content: { label: 'Improve content', tab: 'text' },
  correct_content: { label: 'Check & correct', tab: null },
  new_topic: { label: 'New topic', tab: null },
  verification: { label: 'Needs verification', tab: null },
}

export function normCode(code) {
  return String(code || '').toUpperCase().replace(/\s+/g, ' ').trim()
}

export function levelOf(code) {
  const m = String(code || '').match(/\d{3}/)
  return m ? `${m[0][0]}00 level` : ''
}

export function deptOf(code) {
  return String(code || '').match(/^[A-Z]+/)?.[0] || ''
}

// Department → course-code prefixes. Departments and course codes don't
// line up 1:1 (Computer Science runs both COS and CSC codes), so scope
// filtering works on prefix groups, not single codes.
const CODE_GROUPS = {
  COS: ['COS', 'CSC'],
  CSC: ['COS', 'CSC'],
  ICT: ['ICT', 'IFT'],
  IFT: ['IFT', 'ICT'],
  CYB: ['CYB'],
  MTH: ['MTH'],
  STA: ['STA'],
  PHY: ['PHY'],
  CHM: ['CHM'],
  INS: ['INS'],
}

const NAME_TO_CODE = {
  'computer science': 'COS',
  'software engineering': 'CSC',
  'information technology': 'ICT',
  'cybersecurity': 'CYB',
  'data science': 'CSC',
  'mathematics': 'MTH',
  'statistics': 'STA',
  'physics': 'PHY',
  'chemistry': 'CHM',
  'insurance': 'INS',
  // Full department list (mirrors the plans read-path mapping). Anything
  // missing here used to resolve to null, which silently widened
  // "My department" task scope to EVERY course in the catalogue.
  biology: 'BIO',
  anatomy: 'ANA',
  'human anatomy': 'ANA',
  biochemistry: 'BCH',
  microbiology: 'MCB',
  'medical laboratory science': 'MLS',
  'medical laboratory technology': 'MLS',
  'science laboratory technology': 'SLT',
  physiology: 'PIO',
  medicine: 'MBBS',
  'medicine and surgery': 'MBBS',
  'medicine and surgery (mbbs/mbchb)': 'MBBS',
  mbbs: 'MBBS',
  nursing: 'NSC',
  'nursing science': 'NSC',
  pharmacy: 'PHB',
  pharmacology: 'PST',
  physiotherapy: 'PHS',
  'public health': 'PHS',
  'public health science': 'PHS',
  radiography: 'RAD',
  'radiography and radiological science': 'RAD',
  philosophy: 'PHL',
  'engineering (electrical)': 'EEE',
  'engineering (mechanical)': 'MEE',
  'engineering (civil)': 'CEE',
  'engineering (chemical)': 'TCH',
  'electrical engineering': 'EEE',
  'electrical and electronic engineering': 'EEE',
  'mechanical engineering': 'MEE',
  'civil engineering': 'CEE',
  'chemical engineering': 'TCH',
  economics: 'ECO',
  'mass communication': 'MCM',
  'political science': 'POL',
  law: 'LAW',
  'english language': 'ENG',
  history: 'HIS',
  psychology: 'PSY',
  sociology: 'SOC',
  architecture: 'ARC',
  'estate management': 'ESM',
  geography: 'GEO',
  geology: 'GEY',
  'marine science': 'MSE',
  'environmental science': 'ENS',
  'fine arts': 'FAA',
  'fine and applied arts': 'FAA',
  'performing arts': 'THA',
  'theatre arts': 'THA',
  'library science': 'LIS',
  'library and information science': 'LIS',
  'international relations': 'IRS',
  criminology: 'CSS',
  'criminology and security studies': 'CSS',
  'forensic science': 'FRS',
  'food science & technology': 'FST',
  'food science and technology': 'FST',
  'human kinetics': 'HKE',
  'human kinetics/physical education': 'HKE',
  'social work': 'SWK',
  agriculture: 'AGR',
  'agricultural science': 'AGR',
}

// Accepts either a plain department name ("Computer Science"), the
// catalogued form ("Computer Science (COS)"), or loose legacy variants.
export function programmeCodeOf(department) {
  const raw = String(department || '')
  // Uppercase-only so "Engineering (Electrical)" doesn't parse as a code.
  const parens = raw.match(/\(([A-Z]{2,5})\b[^)]*\)\s*$/)
  if (parens) return parens[1].toUpperCase()
  const lower = raw.trim().toLowerCase().replace(/\s+/g, ' ')
  if (NAME_TO_CODE[lower]) return NAME_TO_CODE[lower]
  if (lower.includes('anatom')) return 'ANA'
  if (lower.includes('biochem')) return 'BCH'
  if (lower.includes('microbio')) return 'MCB'
  if (lower.includes('medical lab') || lower === 'mls') return 'MLS'
  if (lower.includes('physiolog') && !lower.includes('physiother')) return 'PIO'
  if (lower.includes('nurs')) return 'NSC'
  if (lower.includes('mbbs') || lower.includes('medicine')) return 'MBBS'
  if (lower.includes('pharmacolog')) return 'PST'
  if (lower.includes('pharm')) return 'PHB'
  if (lower.includes('physiother')) return 'PHS'
  if (lower.includes('radiograph')) return 'RAD'
  if (lower.includes('public health')) return 'PHS'
  if (lower.includes('human kinetics') || lower === 'hke') return 'HKE'
  if (lower.includes('forensic')) return 'FRS'
  if (lower.includes('criminology')) return 'CSS'
  if (lower.includes('food science')) return 'FST'
  if (lower.includes('social work')) return 'SWK'
  if (lower.includes('international relations')) return 'IRS'
  if (lower.includes('mass communication')) return 'MCM'
  if (lower.includes('estate management')) return 'ESM'
  if (lower.includes('marine science')) return 'MSE'
  if (/\belectrical\b/.test(lower) && lower.includes('engineer')) return 'EEE'
  if (/\bmechanical\b/.test(lower) && lower.includes('engineer')) return 'MEE'
  if (/\bcivil\b/.test(lower) && lower.includes('engineer')) return 'CEE'
  if (/\bchemical\b/.test(lower) && lower.includes('engineer')) return 'TCH'
  return null
}

export function prefixesForProgramme(code) {
  const c = String(code || '').toUpperCase()
  return CODE_GROUPS[c] || (c ? [c] : null)
}

// --- organizer tiers ----------------------------------------------------
// Ladder above Reviewer: Level (one level in a dept) → Department →
// Faculty → School. Attained via an organizer role, admin, or points.
export const ORGANIZER_ORDER = ['level', 'dept', 'faculty', 'school']
export const ORGANIZER_THRESHOLDS = { level: 75, dept: 300, faculty: 1000, school: 2500 }
// Computing/Sciences faculty grouping (departments sharing one faculty).
const FACULTY_SCIENCES = ['COS', 'CSC', 'ICT', 'IFT', 'CYB', 'MTH', 'STA', 'PHY', 'CHM']

function digitOfLevel(level) {
  const m = String(level || '').match(/(\d)/)
  return m ? m[1] : null
}

export function organizerTierOf(user, points = 0) {
  if (!user) return null
  if (user.admin) return 'school'
  const roleTier = { level_organizer: 'level', dept_organizer: 'dept', faculty_organizer: 'faculty', school_organizer: 'school' }[user.role] || null
  let pointsTier = null
  for (const t of ORGANIZER_ORDER) if ((points || 0) >= ORGANIZER_THRESHOLDS[t]) pointsTier = t
  const idx = (t) => (t ? ORGANIZER_ORDER.indexOf(t) : -1)
  return idx(roleTier) >= idx(pointsTier) ? roleTier : pointsTier
}

// Course-code scope for an organizer tier. prefixes=null means everywhere.
// attainedTier (slot-filtered) overrides the points/role eligibility when
// provided by callers that computed capacity.
export function organizerScope(user, points = 0, attainedTier) {
  const tier = attainedTier !== undefined ? attainedTier : organizerTierOf(user, points)
  if (!tier) return null
  const programme = programmeCodeOf(user?.department)
  const deptPrefixes = prefixesForProgramme(programme || '')
  if (tier === 'school') return { tier, prefixes: null, digit: null, label: 'Whole school' }
  if (tier === 'faculty') {
    const mine = deptPrefixes || []
    const sciences = mine.some(p => FACULTY_SCIENCES.includes(p))
    return { tier, prefixes: sciences ? FACULTY_SCIENCES : mine, digit: null, label: sciences ? 'Sciences faculty' : 'Faculty' }
  }
  if (tier === 'dept') return { tier, prefixes: deptPrefixes || [], digit: null, label: user?.department || 'Department' }
  return { tier, prefixes: deptPrefixes || [], digit: digitOfLevel(user?.level), label: `${user?.department || 'Department'} · ${user?.level || ''}`.trim() }
}

export function courseInScope(code, scope) {
  if (!scope) return false
  if (scope.prefixes && !scope.prefixes.includes(deptOf(code))) return false
  if (scope.digit) {
    const m = String(code || '').match(/\d/)
    if (m && m[0] !== scope.digit) return false
  }
  return true
}

// --- tier slots ---------------------------------------------------------
// Reviewers are unlimited (role-based). Organizer tiers above them have
// capacity: STANDARD_MIN_SLOTS are guaranteed minimums; the tier above
// may raise the cap for the tier below to make room.
// Level/Dept/Faculty run on DYNAMIC MERIT: eligibility and holder
// ranking use points earned in the last ROLLING_DAYS days — cross the
// threshold AND sit in the top-N current scorers to hold the seat, and
// you lose it automatically if your recent contribution slides back.
// Every point counts at full value toward merit (10/5/2 by source) —
// the level algorithm judges recency (rolling window), quality
// (≥60% lifetime approval rate, ≥5 decided), and breadth (above
// Level, ≥2 content types in the window), never discounts honest
// work by source. School Organizer is the exception: lifetime
// points + appointment (admins / school_organizer role always seated).
// Admins and explicitly role-assigned organizers are guaranteed a
// seat at their tier regardless of cap in both algorithms. Dynamic
// tiers add graduated grace: previous holders stay in the pool down
// to a retention fraction of the threshold (Level 80%, Dept 70%,
// Faculty 60%) — softer landings higher up, but ranking by current
// score still pushes a sliding holder out.
export const STANDARD_MIN_SLOTS = { level: 5, dept: 2, faculty: 1, school: 1 }

export async function getTierSlots() {
  const mins = { ...STANDARD_MIN_SLOTS }
  try {
    const col = await getCollection('apex_config')
    const doc = await col.findOne({ _id: 'tier_slots' })
    const raw = doc?.slots || {}
    for (const t of ORGANIZER_ORDER) {
      const n = Math.floor(Number(raw[t]))
      if (Number.isFinite(n) && n > 0) mins[t] = Math.max(n, STANDARD_MIN_SLOTS[t])
    }
  } catch {}
  return mins
}

const ROLE_TIER = { level_organizer: 'level', dept_organizer: 'dept', faculty_organizer: 'faculty', school_organizer: 'school' }

// Holders are recomputed from full-collection aggregations — doing that
// on every /me, /organize and /tasks request made the console crawl.
// Points move slowly, so a 60s in-flight-deduped cache (keyed by the
// slot values, so a slots change busts it immediately) is plenty.
let holdersCache = null
// Previous computation's holder sets — retention grace (see below)
// only applies to people who held the seat last recomputation.
// Persisted to apex_config (tier_holders_snapshot) so grace survives
// server restarts; seeded once from lifetime-points holders.
let prevHolders = null
let prevHoldersLoaded = false
export async function computeTierHolders(slotsIn) {
  const slots = slotsIn || await getTierSlots()
  const key = ORGANIZER_ORDER.map(t => slots[t]).join(',')
  const now = Date.now()
  if (holdersCache?.key === key && now - holdersCache.at < 60000) return holdersCache.promise
  const promise = computeTierHoldersUncached(slots)
  holdersCache = { at: now, key, promise }
  try {
    return await promise
  } catch (e) {
    if (holdersCache?.promise === promise) holdersCache = null
    throw e
  }
}

async function computeTierHoldersUncached(slots) {
  const holders = { level: new Set(), dept: new Set(), faculty: new Set(), school: new Set() }
  const pointsBy = {}
  const rollingBy = {}
  const rollingCore = {}, rollingCards = {}, rollingReviews = {}
  let decidedBy = {}
  let rollingTypesBy = {}
  try {
    const mats = await getCollection('user_materials')
    // Live points count EVERY approved contribution kind — materials,
    // notes (readings) and past questions alike. Counting only
    // user_materials meant an approved note/question earned its
    // author a flat 0 and their points never moved.
    const LIVE_AUTHOR = { status: { $nin: ['pending', 'rejected', 'revoked'] } }
    const liveByAuthor = (col) => col.aggregate([
      { $match: LIVE_AUTHOR },
      { $group: { _id: '$authorEmail', n: { $sum: 1 } } },
    ]).toArray().catch(() => [])
    const [matRows, readingRows, questionRows, cardRows, users] = await Promise.all([
      mats.aggregate([
        { $match: { isPublic: { $ne: false }, status: { $nin: ['pending', 'rejected', 'revoked'] } } },
        { $group: { _id: ownerExpr(), n: { $sum: 1 } } },
      ]).toArray().catch(() => []),
      getCollection('readings').then(cc => liveByAuthor(cc)).catch(() => []),
      getCollection('questions').then(cc => liveByAuthor(cc)).catch(() => []),
      getCollection('theory_references').then(cc => liveByAuthor(cc)).catch(() => []),
      getCollection('users').then(cc => cc.find({ $or: [{ role: { $in: ['editor', 'official', 'admin', 'level_organizer', 'dept_organizer', 'faculty_organizer', 'school_organizer'] } }, { admin: true }] })
        .project({ email: 1, role: 1, admin: 1 }).limit(1000).toArray()).catch(() => []),
    ])
    for (const r of [...matRows, ...readingRows, ...questionRows]) {
      const email = String(r._id || '').toLowerCase()
      if (email) pointsBy[email] = (pointsBy[email] || 0) + r.n * POINTS_PER_MATERIAL
    }
    // Flashcards earn a small creation credit (2 pts each) — only docs
    // carrying an authorEmail count; the seeded bank has none.
    for (const r of cardRows) {
      const email = String(r._id || '').toLowerCase()
      if (email) pointsBy[email] = (pointsBy[email] || 0) + r.n * POINTS_PER_FLASHCARD
    }
    for (const name of ['questions', 'readings', 'user_materials']) {
      const col = name === 'user_materials' ? mats : await getCollection(name).catch(() => null)
      if (!col) continue
      const agg = await col.aggregate([
        { $match: { reviewedBy: { $ne: null }, status: { $ne: 'pending' } } },
        { $group: { _id: '$reviewedBy', n: { $sum: 1 } } },
      ]).toArray().catch(() => [])
      for (const r of agg) {
        const email = String(r._id || '').toLowerCase()
        if (email) pointsBy[email] = (pointsBy[email] || 0) + r.n * POINTS_PER_REVIEW
      }
    }
    // Rolling-window points (last ROLLING_DAYS) — the dynamic merit
    // currency for Level/Dept/Faculty, split by source (core/cards/
    // reviews) for reporting; all sources count at full value.
    // Dates in the wild are ISO strings on some docs, hence $toDate.
    const ROLLING_DAYS = 90
    const cutoff = new Date(Date.now() - ROLLING_DAYS * 86400000)
    const rollingTypes = new Map()
    const addTo = (map, email, n) => { const e = String(email || '').toLowerCase(); if (e) map[e] = (map[e] || 0) + n }
    const noteType = (email, type) => {
      const e = String(email || '').toLowerCase()
      if (!e) return
      if (!rollingTypes.has(e)) rollingTypes.set(e, new Set())
      rollingTypes.get(e).add(type)
    }
    const rollingLive = async (col, expr, mult, map, type, extraMatch = {}) => {
      if (!col) return
      const rows = await col.aggregate([
        { $addFields: { _d: { $toDate: '$createdAt' } } },
        { $match: { ...LIVE_AUTHOR, ...extraMatch, _d: { $gte: cutoff } } },
        { $group: { _id: expr, n: { $sum: 1 } } },
      ]).toArray().catch(() => [])
      for (const r of rows) { addTo(map, r._id, r.n * mult); noteType(r._id, type) }
    }
    await Promise.all([
      rollingLive(mats, ownerExpr(), POINTS_PER_MATERIAL, rollingCore, 'materials', { isPublic: { $ne: false } }),
      getCollection('readings').then(cc => rollingLive(cc, '$authorEmail', POINTS_PER_MATERIAL, rollingCore, 'readings')).catch(() => {}),
      getCollection('questions').then(cc => rollingLive(cc, '$authorEmail', POINTS_PER_MATERIAL, rollingCore, 'questions')).catch(() => {}),
      getCollection('theory_references').then(cc => rollingLive(cc, '$authorEmail', POINTS_PER_FLASHCARD, rollingCards, 'flashcards')).catch(() => {}),
      (async () => {
        for (const name of ['questions', 'readings', 'user_materials']) {
          const col = name === 'user_materials' ? mats : await getCollection(name).catch(() => null)
          if (!col) continue
          const rows = await col.aggregate([
            { $addFields: { _d: { $toDate: { $ifNull: ['$reviewedAt', '$updatedAt'] } } } },
            { $match: { reviewedBy: { $ne: null }, status: { $ne: 'pending' }, _d: { $gte: cutoff } } },
            { $group: { _id: '$reviewedBy', n: { $sum: 1 } } },
          ]).toArray().catch(() => [])
          for (const r of rows) addTo(rollingReviews, r._id, r.n * POINTS_PER_REVIEW)
        }
      })(),
    ])
    for (const m of [rollingCore, rollingCards, rollingReviews]) {
      for (const [e, n] of Object.entries(m)) rollingBy[e] = (rollingBy[e] || 0) + n
    }

    // Lifetime approval quality per author: approved vs rejected
    // decided submissions (pending/revoked don't count either way;
    // missing status on old material docs means live/approved).
    // Spam that keeps getting declined stops climbing tiers.
    const decidedAgg = async (col, expr) => {
      if (!col) return
      const rows = await col.aggregate([
        { $group: { _id: { a: expr, st: '$status' }, n: { $sum: 1 } } },
      ]).toArray().catch(() => [])
      for (const r of rows) {
        const e = String(r._id?.a || '').toLowerCase()
        if (!e) continue
        const st = String(r._id?.st || 'approved')
        if (st === 'pending' || st === 'revoked') continue
        const d = (decidedBy[e] = decidedBy[e] || { approved: 0, rejected: 0 })
        if (st === 'rejected') d.rejected += r.n
        else d.approved += r.n
      }
    }
    await Promise.all([
      decidedAgg(mats, ownerExpr()),
      getCollection('readings').then(cc => decidedAgg(cc, '$authorEmail')).catch(() => {}),
      getCollection('questions').then(cc => decidedAgg(cc, '$authorEmail')).catch(() => {}),
    ])
    rollingTypesBy = Object.fromEntries([...rollingTypes].map(([k, v]) => [k, [...v]]))

    const byEmail = {}
    for (const u of users) byEmail[String(u.email || '').toLowerCase()] = u
    const candidates = [...new Set([...Object.keys(pointsBy), ...Object.keys(rollingBy), ...Object.keys(byEmail)])]
    for (const email of candidates) if (!(email in pointsBy)) pointsBy[email] = 0

    // Load previous holders (for retention grace) once per process.
    if (!prevHolders && !prevHoldersLoaded) {
      prevHoldersLoaded = true
      try {
        const cfg = await getCollection('apex_config').catch(() => null)
        const snap = cfg ? await cfg.findOne({ _id: 'tier_holders_snapshot' }).catch(() => null) : null
        if (snap?.holders) {
          prevHolders = {
            level: new Set(snap.holders.level || []),
            dept: new Set(snap.holders.dept || []),
            faculty: new Set(snap.holders.faculty || []),
            school: new Set(snap.holders.school || []),
          }
        }
      } catch {}
      if (!prevHolders) {
        // First run ever: grandfather the previous (lifetime-points)
        // holders so the algorithm switch itself evicts nobody.
        prevHolders = { level: new Set(), dept: new Set(), faculty: new Set(), school: new Set() }
        for (const tier of ['level', 'dept', 'faculty']) {
          const ti2 = ORGANIZER_ORDER.indexOf(tier)
          const elig = candidates.filter(email => {
            const u = byEmail[email]
            if (u?.admin) return true
            const rt = ROLE_TIER[u?.role]
            if (rt && ORGANIZER_ORDER.indexOf(rt) >= ti2) return true
            return (pointsBy[email] || 0) >= ORGANIZER_THRESHOLDS[tier]
          }).sort((a, b) => ((pointsBy[b] || 0) - (pointsBy[a] || 0)) || a.localeCompare(b))
          const set = new Set(elig.filter(email => {
            const u = byEmail[email]
            const rt = ROLE_TIER[u?.role]
            return !!u?.admin || (!!rt && ORGANIZER_ORDER.indexOf(rt) >= ti2)
          }))
          for (const email of elig) {
            if (set.size >= slots[tier]) break
            set.add(email)
          }
          prevHolders[tier] = set
        }
      }
    }

    for (const tier of ORGANIZER_ORDER) {
      const ti = ORGANIZER_ORDER.indexOf(tier)
      // School Organizer keeps the lifetime/appointment algorithm;
      // the tiers below it are dynamic-merit (rolling window).
      const dynamic = tier !== 'school'
      // Merit score: every rolling point at full value, whatever its
      // source — same number the user sees as their points.
      const scoreOf = (email) => dynamic ? (rollingBy[email] || 0) : (pointsBy[email] || 0)
      // Quality + diversity gates (dynamic tiers only; appointments
      // above bypass via guaranteed seats). Below 5 decided
      // submissions there is no signal either way — pass.
      const qualityOk = (email) => {
        if (!dynamic) return true
        const d = decidedBy[email]
        if (d && d.approved + d.rejected >= 5 && d.approved / (d.approved + d.rejected) < 0.6) return false
        if (tier !== 'level' && (rollingTypes.get(email)?.size || 0) < 2) return false
        return true
      }
      // Grace scales with height (hysteresis): entering needs the full
      // threshold, but a PREVIOUS holder only needs the retention
      // fraction of it to stay in the pool (Level 80%, Dept 70%,
      // Faculty 60%). Ranking is still by current score, so a sliding
      // holder is still pushed out by anyone currently scoring above
      // them — grace against a bad month, not a licence to coast.
      // Previous holders are tracked in-memory across recomputations
      // (prevHolders); a cold server starts everyone at the entry bar.
      const RETAIN_FRACTION = { level: 0.8, dept: 0.7, faculty: 0.6 }
      const retainBar = dynamic ? ORGANIZER_THRESHOLDS[tier] * (RETAIN_FRACTION[tier] ?? 1) : 0
      const wasHolder = (email) => dynamic && !!prevHolders?.[tier]?.has(email)
      const eligible = candidates.filter(email => {
        const u = byEmail[email]
        if (u?.admin) return true
        const rt = ROLE_TIER[u?.role]
        if (rt && ORGANIZER_ORDER.indexOf(rt) >= ti) return true
        if (!qualityOk(email)) return false
        const s = scoreOf(email)
        if (!dynamic) return s >= ORGANIZER_THRESHOLDS[tier]
        return s >= ORGANIZER_THRESHOLDS[tier] || (wasHolder(email) && s >= retainBar)
      })
      eligible.sort((a, b) => (scoreOf(b) - scoreOf(a)) || ((pointsBy[b] || 0) - (pointsBy[a] || 0)) || a.localeCompare(b))
      const guaranteed = eligible.filter(email => {
        const u = byEmail[email]
        const rt = ROLE_TIER[u?.role]
        return !!u?.admin || (!!rt && ORGANIZER_ORDER.indexOf(rt) >= ti)
      })
      const set = new Set(guaranteed)
      for (const email of eligible) {
        if (set.size >= slots[tier]) break
        set.add(email)
      }
      holders[tier] = set
    }
    prevHolders = holders
    // Persist snapshot for retention grace across restarts (fire-and-forget).
    getCollection('apex_config').then(col => col.updateOne(
      { _id: 'tier_holders_snapshot' },
      { $set: { holders: { level: [...holders.level], dept: [...holders.dept], faculty: [...holders.faculty], school: [...holders.school] }, at: new Date().toISOString() } },
      { upsert: true }
    )).catch(() => {})
  } catch {}
  return { holders, pointsBy, rollingBy, rollingCore, rollingCards, rollingReviews, decidedBy, rollingTypesBy, slots }
}

// Earned Reviewer: lifetime points + approval quality — the queue
// grows itself instead of waiting for admin appointments. Officials
// appointed by admins still qualify by role regardless.
export function earnedReviewerInfo(email, pointsBy, decidedBy) {
  const e = String(email || '').toLowerCase()
  const points = pointsBy?.[e] || 0
  const d = decidedBy?.[e]
  const decided = d ? d.approved + d.rejected : 0
  const rate = decided ? d.approved / decided : null
  return { earned: points >= 100 && decided >= 5 && rate !== null && rate >= 0.6, points, decided, rate }
}

// Next dynamic tier + how far this user is toward it (for progress UI).
// School is excluded — it runs on the lifetime/appointment algorithm.
const DYNAMIC_ORDER = ['level', 'dept', 'faculty']
export function meritProgressFor(email, snapshot = {}) {
  const { holders, rollingCore = {}, rollingCards = {}, rollingReviews = {}, decidedBy = {}, rollingTypesBy = {} } = snapshot || {}
  const e = String(email || '').toLowerCase()
  let heldIdx = -1
  DYNAMIC_ORDER.forEach((t, i) => { if (holders?.[t]?.has(e)) heldIdx = i })
  if (heldIdx >= DYNAMIC_ORDER.length - 1) return null
  const nextTier = DYNAMIC_ORDER[heldIdx + 1]
  const threshold = ORGANIZER_THRESHOLDS[nextTier]
  const core = rollingCore[e] || 0
  const reviews = rollingReviews[e] || 0
  const cards = rollingCards[e] || 0
  // Merit score = full 90-day points (no source discounting): the bar
  // and the user's points are the same number, nothing hidden.
  const score = core + reviews + cards
  const d = decidedBy[e]
  const decided = d ? d.approved + d.rejected : 0
  return {
    nextTier,
    score: Math.round(score),
    threshold,
    pct: Math.min(100, Math.round((score / threshold) * 100)),
    fullPoints: Math.round(score),
    breakdown: { core, reviews, cards },
    approvalRate: decided ? Math.round((d.approved / decided) * 100) : null,
    decided,
    types: rollingTypesBy[e] || [],
  }
}

// Highest organizer tier this user actually holds (capacity-filtered).
// Falls back to eligibility when holders weren't computed.
export function tierOfUser(user, points = 0, holders) {
  if (!user) return null
  if (user.admin) return 'school'
  if (!holders) return organizerTierOf(user, points)
  const email = String(user.email || '').toLowerCase()
  for (const t of [...ORGANIZER_ORDER].reverse()) if (holders[t]?.has(email)) return t
  return null
}

// --- topic matching -------------------------------------------------
// Bank items carry free-text section/topic/title fields, so topic
// assignment is an overlap match, never an exact-string assumption.
function tokenSet(s) {
  return new Set(String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2))
}

function matchTopic(text, topicTitles, topicTokens) {
  const toks = tokenSet(text)
  if (!toks.size || !topicTitles.length) return null
  const exact = topicTitles.find(t => t.toLowerCase() === String(text || '').trim().toLowerCase())
  if (exact) return exact
  // Geometric-mean overlap: a long seed sentence mentioning one word of a
  // short title must not count as covering that topic.
  let best = null, bestScore = 0, bestHits = 0, bestTopicSize = Infinity
  topicTitles.forEach((title, i) => {
    const b = topicTokens[i]
    if (!b.size) return
    let hit = 0
    for (const t of toks) if (b.has(t)) hit++
    const score = hit / Math.sqrt(toks.size * b.size)
    if (score > bestScore) { bestScore = score; best = title; bestHits = hit; bestTopicSize = b.size }
  })
  if (bestScore < 0.35) return null
  if (bestTopicSize > 1 && bestHits < 2) return null
  return best
}

// Curriculum titles are not always titles — some are whole paragraphs.
// Labels use a short form (first clause, word-boundary cut at 64 chars);
// the full title stays on the task for matching and deep links.
export function shortTopicTitle(title) {
  let t = String(title || '').replace(/\s+/g, ' ').trim()
  const cut = t.split(/\s+[–—-]\s+|\s*[:;]\s*/)[0].trim()
  if (cut.length >= 12) t = cut
  if (t.length > 64) {
    const words = t.slice(0, 64).split(' ')
    words.pop()
    t = words.join(' ') + '…'
  }
  return t
}

const PUBLIC_MATCH = { isPublic: { $ne: false }, status: { $nin: ['pending', 'rejected', 'revoked'] } }

// Task generation aggregates the whole bank per scope — cache per
// (prefixes, digit) for 60s with in-flight dedupe, same rationale as
// the tier-holders cache above. Gaps don't change minute to minute.
const tasksCache = new Map()
export async function generateTasks(opts = {}) {
  const { prefixes = null, digit = null, university = null, course = null } = opts
  const key = `${(prefixes || []).join(',')}|${digit || ''}|${university || ''}|${course || ''}`
  const hit = tasksCache.get(key)
  if (hit && Date.now() - hit.at < 60000) return hit.promise
  const promise = generateTasksUncached(opts)
  tasksCache.set(key, { at: Date.now(), promise })
  try {
    return await promise
  } catch (e) {
    if (tasksCache.get(key)?.promise === promise) tasksCache.delete(key)
    throw e
  }
}

async function generateTasksUncached({ prefixes = null, digit = null, university = null, course = null } = {}) {
  const coursesCol = await getCollection('courses')
  const catalogue = await coursesCol.find({}).project({ code: 1, title: 1, color: 1 }).toArray().catch(() => [])
  const meta = {}
  for (const c of catalogue) meta[normCode(c.code)] = c
  const codes = Object.keys(meta)
  if (!codes.length) return { tasks: [], total: 0, courses: [] }

  const scopeCodes = (prefixes ? codes.filter(cd => prefixes.includes(deptOf(cd))) : codes)
    .filter(cd => !digit || String(cd).match(/\d/)?.[0] === digit)
  if (!scopeCodes.length) return { tasks: [], total: 0, courses: [] }
  // Course options for the filter pill: every course in scope, even
  // ones whose tasks didn't make the balanced cut below.
  const courses = scopeCodes
    .map(code => ({ code, title: meta[code]?.title || code, color: meta[code]?.color || null }))
    .sort((a, b) => a.code.localeCompare(b.code))
  const scopedCodes = course ? scopeCodes.filter(cd => cd === normCode(course)) : scopeCodes
  if (!scopedCodes.length) return { tasks: [], total: 0, courses }

  const [topicDocs, sectionAgg, matAgg, readingDocs] = await Promise.all([
    getCollection('curriculum_topics').then(c => c.find({ courseCode: { $in: scopedCodes } }).sort({ order: 1 }).project({ courseCode: 1, title: 1, name: 1, order: 1, id: 1, university: 1, baseId: 1, status: 1, deleted: 1 }).toArray()).catch(() => []),
    getCollection('questions').then(c => c.aggregate([
      { $match: { courseCode: { $in: scopedCodes } } },
      { $group: { _id: { code: '$courseCode', section: '$section' }, n: { $sum: 1 } } },
    ]).toArray()).catch(() => []),
    getCollection('user_materials').then(c => c.aggregate([
      { $match: { ...PUBLIC_MATCH, courseCode: { $in: scopedCodes } } },
      { $group: { _id: { code: '$courseCode', kind: '$itemKind', topic: '$topic' }, n: { $sum: 1 } } },
    ]).toArray()).catch(() => []),
    getCollection('readings').then(c => c.find({ courseCode: { $in: scopedCodes } }).project({ courseCode: 1, title: 1 }).limit(3000).toArray()).catch(() => []),
  ])

  // Topics per course (ordered as stored), as the requesting
  // university sees them: universal base + its approved overlays.
  const rawTopicsByCourse = {}
  for (const d of topicDocs) {
    const code = normCode(d.courseCode)
    if (!code) continue
    ;(rawTopicsByCourse[code] = rawTopicsByCourse[code] || []).push(d)
  }
  const topicsByCourse = {}
  for (const code of Object.keys(rawTopicsByCourse)) {
    topicsByCourse[code] = effectiveTopics(rawTopicsByCourse[code], university)
      .map(t => String(t.title || t.name || '').trim())
      .filter(Boolean)
  }

  // Token sets computed ONCE per course (not per row) — on a big bank
  // this is the difference between instant and a page that never loads.
  const tokensByCourse = {}
  for (const code of Object.keys(topicsByCourse)) {
    tokensByCourse[code] = topicsByCourse[code].map(tokenSet)
  }

  // Question counts per topic (section match, then overlap).
  const qByTopic = {}
  for (const row of sectionAgg) {
    const code = normCode(row._id?.code)
    const titles = topicsByCourse[code] || []
    const topic = matchTopic(row._id?.section, titles, tokensByCourse[code] || [])
    if (!topic) continue
    qByTopic[code] = qByTopic[code] || {}
    qByTopic[code][topic] = (qByTopic[code][topic] || 0) + row.n
  }

  // Material counts per topic + course audio totals.
  const matByTopic = {} // code -> topic -> {pdf, video}
  const audioByCourse = {}
  const pdfByCourse = {}
  for (const row of matAgg) {
    const code = normCode(row._id?.code)
    const kind = String(row._id?.kind || '').toLowerCase()
    if (!code || !kind) continue
    if (kind === 'audio') { audioByCourse[code] = (audioByCourse[code] || 0) + row.n; continue }
    if (kind === 'pdf') pdfByCourse[code] = (pdfByCourse[code] || 0) + row.n
    if (kind !== 'pdf' && kind !== 'video') continue
    const titles = topicsByCourse[code] || []
    const topic = matchTopic(row._id?.topic, titles, tokensByCourse[code] || [])
    if (!topic) continue
    matByTopic[code] = matByTopic[code] || {}
    const bucket = (matByTopic[code][topic] = matByTopic[code][topic] || { pdf: 0, video: 0 })
    bucket[kind] += row.n
  }

  // Reading (notes) counts per topic by title match.
  const readByTopic = {}
  for (const r of readingDocs) {
    const code = normCode(r.courseCode)
    const titles = topicsByCourse[code] || []
    const topic = matchTopic(r.title, titles, tokensByCourse[code] || [])
    if (!topic) continue
    readByTopic[code] = readByTopic[code] || {}
    readByTopic[code][topic] = (readByTopic[code][topic] || 0) + 1
  }

  const tasks = []
  for (const code of scopedCodes) {
    const titles = topicsByCourse[code] || []
    const base = {
      courseCode: code,
      courseTitle: meta[code]?.title || '',
      color: meta[code]?.color || null,
      dept: deptOf(code),
      level: levelOf(code),
      topics: titles.length,
    }
    const push = (type, label, detail, points, topicTitle, deficit) =>
      tasks.push({ key: `${type}:${code}:${topicTitle || ''}`, type, label, detail, points, topicTitle: topicTitle || null, topicShort: topicTitle ? shortTopicTitle(topicTitle) : null, deficit, ...base })

    // Create-new work: a course with few/no curriculum topics needs its
    // topic list built first — previously these courses generated no
    // tasks at all and were invisible.
    if (titles.length < 5) {
      push('new_topic', `Create new topics for ${code}`,
        titles.length ? `${code} · only ${titles.length} topic${titles.length === 1 ? '' : 's'} in the curriculum so far` : `${code} · no topics in the curriculum yet`,
        30, null, 3)
    }

    for (const topicTitle of titles) {
      const short = shortTopicTitle(topicTitle)
      const qs = qByTopic[code]?.[topicTitle] || 0
      const pdfs = matByTopic[code]?.[topicTitle]?.pdf || 0
      const videos = matByTopic[code]?.[topicTitle]?.video || 0
      const notes = readByTopic[code]?.[topicTitle] || 0
      let deficit = 0
      if (qs === 0) { push('past_questions', `Add past questions on “${short}”`, `${code} · no past questions for this topic yet`, 20, topicTitle, ++deficit) }
      if (pdfs === 0 && notes === 0) {
        push('missing_resources', `Add a PDF for “${short}”`, `${code} · no PDF or notes for this topic yet`, 25, topicTitle, ++deficit)
      } else if (pdfs === 0) {
        push('missing_resources', `Upload a PDF for “${short}”`, `${code} · notes exist, no PDF yet`, 20, topicTitle, ++deficit)
      } else if (notes === 0) {
        push('topic_completion', `Write notes for “${short}”`, `${code} · PDF exists, no written notes yet`, 20, topicTitle, ++deficit)
      }
      if (videos === 0) { push('video_resources', `Add a video for “${short}”`, `${code} · no video lesson for this topic yet`, 20, topicTitle, ++deficit) }

      // Improve / correct work on what already exists:
      const present = [
        qs > 0 && 'past questions',
        pdfs > 0 && 'a PDF',
        videos > 0 && 'a video',
        notes > 0 && 'notes',
      ].filter(Boolean)
      if (present.length === 1) {
        push('improve_content', `Improve “${short}”`, `${code} · only ${present[0]} so far — deepen this topic`, 15, topicTitle, 1)
      }
      if (pdfs + videos >= 2 && notes === 0 && qs === 0) {
        push('correct_content', `Check & correct “${short}”`, `${code} · ${pdfs + videos} existing resources to verify for accuracy`, 15, topicTitle, 1)
      }
    }

    // Course-wide gaps stay course-level: audiobooks and verification.
    if (!(audioByCourse[code] > 0)) {
      push('audio_resources', `Add audiobooks for ${code}`, `${titles.length} topics — no audio version yet`, 20, null, 1)
    }
    if ((pdfByCourse[code] || 0) >= 2) {
      push('verification', `Verify materials for ${code}`, `${pdfByCourse[code]} resources to check for accuracy and usefulness`, 15, null, 1)
    }
  }

  // Most-underserved first, but balanced across types: pure deficit
  // sorting fills the page with one kind of work (empty courses have
  // hundreds of deficit-3 topics) and hides notes/PDF/question tasks.
  // Round-robin by type keeps every kind of contribution visible.
  tasks.sort((a, b) => b.deficit - a.deficit || b.points - a.points || b.topics - a.topics || a.courseCode.localeCompare(b.courseCode))
  const byType = {}
  for (const t of tasks) (byType[t.type] = byType[t.type] || []).push(t)
  const balanced = []
  const TYPE_ORDER = ['missing_resources', 'past_questions', 'video_resources', 'topic_completion', 'improve_content', 'correct_content', 'new_topic', 'audio_resources', 'verification']
  let progressed = true
  while (balanced.length < 60 && progressed) {
    progressed = false
    for (const ty of TYPE_ORDER) {
      const queue = byType[ty]
      if (queue?.length) { balanced.push(queue.shift()); progressed = true; if (balanced.length >= 60) break }
    }
  }
  return { tasks: balanced, total: tasks.length, courses }
}

// Single source of truth for points, shared by /me and the leaderboard
// so the two views can never disagree.
export const POINTS_PER_MATERIAL = 10
// Small creation credit per authored flashcard (theory reference).
export const POINTS_PER_FLASHCARD = 2
// Reviewers (officials/admins) earn this per completed review — approve
// or decline alike; edit-only saves earn nothing until a verdict lands.
export const POINTS_PER_REVIEW = 5

export function ownerExpr() {
  return { $ifNull: ['$uploaderEmail', '$ownerEmail'] }
}
