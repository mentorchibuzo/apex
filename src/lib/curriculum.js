// Curriculum core: CCMAS-shaped model with core-vs-university origin.
//
// discipline -> programme -> level -> semester -> course {units, status,
// LH/PH, semester, core, outcomes, sections} -> topic -> activities
// (single store, origin-tagged: 'core' or a university code).

export const MASTERY_BAR = 80

export function normalizeCourse(code) {
  return (code || '').trim().toUpperCase().replace(/\s+/g, ' ').replace(/^([A-Z]+)(\d+)$/, '$1 $2')
}

export function originOf(activity) {
  return activity.origin || 'core'
}

// --- university scope ---------------------------------------------------
// Profiles store school as a display string ("University of Lagos
// (UNILAG)"); curriculum content is scoped by a short key. Universal
// (core) material has university=null and is the default for everyone.
// A university's edits never touch the universal doc: they land as
// overlay docs (university=<key>, status pending -> approved by a
// reviewer of the same university) that replace/hide/extend the
// universal list for that university's viewers only.
export function universityKeyOf(input) {
  const raw = typeof input === 'string'
    ? input
    : (input?.university || input?.school || '')
  const s = String(raw || '').trim()
  if (!s) return null
  // "University of Lagos (UNILAG)" / "... (AE-FUNAI)" -> the code.
  const paren = s.match(/\(([A-Za-z0-9][A-Za-z0-9\-]{1,11})\)\s*$/)
  if (paren) return paren[1].toUpperCase()
  // Bare code already ("UNILAG") -> keep as-is, uppercased.
  if (!/\s/.test(s) && s.length <= 16) return s.toUpperCase()
  // No code anywhere ("Bowen University") -> slug of the full name.
  const slug = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return slug || null
}

export function userUniversityOf(user) {
  if (!user) return null
  return universityKeyOf(user.university) || universityKeyOf(user.school)
}

// Core first, then the university's approved additions, stable by order.
// A university fork of a core activity (copyOf=<core id>) REPLACES the
// core entry in place; a fork with deleted=true hides it. University
// additions without copyOf append after the ladder, as before.
export function mergeActivities(coreActs, uniActs) {
  const core = (coreActs || []).filter(a => originOf(a) === 'core')
  const uni = (uniActs || []).filter(a => originOf(a) !== 'core' && a.status !== 'pending' && a.status !== 'rejected')
  const byOrder = (a, b) => (a.order || 0) - (b.order || 0)
  const deletedTargets = new Set(uni.filter(a => a.deleted && a.copyOf).map(a => String(a.copyOf)))
  const forkByCopy = new Map()
  for (const a of uni) if (!a.deleted && a.copyOf) forkByCopy.set(String(a.copyOf), a)
  const out = []
  for (const c of [...core].sort(byOrder)) {
    const cid = String(c._id || c.id || '')
    if (deletedTargets.has(cid)) continue
    const fork = forkByCopy.get(cid)
    out.push(fork ? { ...fork, order: fork.order ?? c.order } : c)
  }
  const additions = uni.filter(a => !a.copyOf && !a.deleted).sort(byOrder)
  return [...out, ...additions]
}

// Effective topic list for one course as seen by a university (or
// everyone, when university is null): universal topics, with that
// university's APPROVED overlays applied — rename forks replace their
// base in place (keeping the base's logical id, so completions /
// activities keyed by topic id still line up), tombstones hide their
// base, and the university's own approved additions append by order.
// With includePending (organizer console / reviewers), pending
// proposals are annotated on the topic they would change
// (pendingTitle / pendingDeleted / pendingId) and pending additions
// are appended flagged pendingOnly — never shown to students.
export function effectiveTopics(docs, university, { includePending = false } = {}) {
  const uni = university ? universityKeyOf(university) : null
  const all = docs || []
  const universal = all.filter(d => !d.university)
  const uniDocs = uni ? all.filter(d => d.university === uni) : []
  const isLive = (d) => d.status !== 'pending' && d.status !== 'rejected'
  const live = uniDocs.filter(isLive)
  const pending = includePending ? uniDocs.filter(d => d.status === 'pending') : []

  const forkByBase = new Map()
  const deletedBases = new Set()
  for (const d of live) {
    if (!d.baseId) continue
    if (d.deleted) deletedBases.add(String(d.baseId))
    else forkByBase.set(String(d.baseId), d)
  }

  const out = []
  for (const t of universal) {
    const baseId = String(t.id ?? t._id)
    if (deletedBases.has(baseId)) continue
    const fork = forkByBase.get(baseId)
    if (fork) out.push({ ...fork, id: t.id ?? fork.id, logicalId: t.id, overlay: 'approved', _baseId: baseId, order: fork.order ?? t.order })
    else out.push({ ...t, logicalId: t.id })
  }
  for (const d of live) {
    if (d.baseId || d.deleted) continue
    out.push({ ...d, logicalId: d.id, overlay: 'approved' })
  }

  if (includePending) {
    const pendByBase = new Map()
    const pendByForkTarget = new Map()
    for (const p of pending) {
      if (p.baseId) pendByBase.set(String(p.baseId), p)
      if (p.forksDocId) pendByForkTarget.set(String(p.forksDocId), p)
    }
    for (const t of out) {
      const p = pendByForkTarget.get(String(t._id)) || pendByBase.get(String(t.id ?? t._id))
      if (p) {
        t.pendingId = String(p._id)
        t.pendingTitle = p.deleted ? null : (p.title || null)
        t.pendingDeleted = !!p.deleted
      }
    }
    for (const p of pending) {
      if (p.baseId || p.deleted) continue
      out.push({ ...p, logicalId: p.id, overlay: 'pending', pendingOnly: true })
    }
  }

  return out
    .map((t, i) => ({ t, i }))
    .sort((a, b) => ((a.t.order ?? 999) - (b.t.order ?? 999)) || (a.i - b.i))
    .map(x => x.t)
}

export function topicMastery(completions, topicId, bar = MASTERY_BAR) {
  const rows = (completions || []).filter(c => c.topicId === topicId && c.kind === 'prove')
  if (!rows.length) return { pct: 0, passed: false, attempts: 0 }
  const best = Math.max(...rows.map(r => r.percentage || 0))
  return { pct: best, passed: best >= bar, attempts: rows.length }
}

export function courseProgress(topics, completions, bar = MASTERY_BAR) {
  let passed = 0
  for (const t of topics || []) {
    if (topicMastery(completions, t.id, bar).passed) passed += 1
  }
  const total = (topics || []).length
  return { topics: total, passed, pct: total ? Math.round((passed / total) * 100) : 0 }
}

// Only these roles may write, and officials only inside their university.
// Comparison goes through universityKeyOf so a profile stored as
// "University of Lagos (UNILAG)" matches the overlay key "UNILAG".
export function canWrite(user, university) {
  if (!user) return false
  if (user.admin || user.role === 'admin') return true
  if (user.role !== 'official') return false
  if (!university) return true // platform-level official
  return userUniversityOf(user) === universityKeyOf(university)
}

export function assertWritable(user, university) {
  if (user && (user.admin || user.role === 'admin')) return { ok: true, scope: 'admin' }
  if (!user || user.role !== 'official') {
    return { ok: false, error: 'Requires official or admin role.' }
  }
  if (university && userUniversityOf(user) !== universityKeyOf(university)) {
    return { ok: false, error: 'Officials can only edit their own university.' }
  }
  return { ok: true, scope: 'official', university: userUniversityOf(user) }
}
