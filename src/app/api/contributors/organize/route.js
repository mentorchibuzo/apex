import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { notifyUser } from '@/lib/notify'
import { colorFor } from '@/lib/plan-colors'
import {
  POINTS_PER_MATERIAL, POINTS_PER_REVIEW, POINTS_PER_FLASHCARD, organizerScope, courseInScope, programmeCodeOf,
  prefixesForProgramme, deptOf, ownerExpr, getTierSlots, computeTierHolders, tierOfUser,
  ORGANIZER_ORDER, STANDARD_MIN_SLOTS,
} from '@/lib/contributor-tasks'
import { resolveUserAvatar } from '@/lib/dice-avatar'
import { effectiveTopics, userUniversityOf } from '@/lib/curriculum'

export const dynamic = 'force-dynamic'

// Organizer console backend (Level / Department / Faculty / School
// organizers, admins included). GET: scoped course audit (topics flagged
// empty) + people under you with points. POST actions mutate courses /
// curriculum topics / send a message — every target is scope-checked.

const LIVE = { status: { $nin: ['pending', 'rejected', 'revoked'] } }
const TIER_LABEL = { level: 'Level Organizer', dept: 'Department Organizer', faculty: 'Faculty Organizer', school: 'School Organizer' }

// Which organizer tiers' slots this tier may set: any tier can only make
// more room for the levels BELOW it (reviewers are unlimited — no slots).
function manageableFor(tier) {
  if (tier === 'school') return [...ORGANIZER_ORDER]
  if (tier === 'faculty') return ['dept', 'level']
  if (tier === 'dept') return ['level']
  return []
}

const FACULTY_SCIENCES = ['COS', 'CSC', 'ICT', 'IFT', 'CYB', 'MTH', 'STA', 'PHY', 'CHM']

// Which faculty bucket this organizer belongs to (their configured
// department list lives in apex_config.faculty_departments[key]).
function facultyKeyFor(user) {
  const prefixes = prefixesForProgramme(programmeCodeOf(user?.department) || '') || []
  if (prefixes.some(p => FACULTY_SCIENCES.includes(p))) return 'sciences'
  return (prefixes[0] || 'faculty').toLowerCase()
}

async function loadFacultyDepartments() {
  const col = await getCollection('apex_config').catch(() => null)
  const doc = col ? await col.findOne({ _id: 'faculty_departments' }).catch(() => null) : null
  return {
    faculties: doc?.faculties && typeof doc.faculties === 'object' ? doc.faculties : {},
    names: doc?.facultyNames && typeof doc.facultyNames === 'object' ? doc.facultyNames : {},
  }
}

async function loadSchoolProfile() {
  const col = await getCollection('apex_config').catch(() => null)
  const doc = col ? await col.findOne({ _id: 'school_profile' }).catch(() => null) : null
  if (!doc || (!doc.name && !doc.imageUrl && !doc.bannerUrl)) return null
  return {
    name: doc.name || '',
    tagline: doc.tagline || '',
    bio: doc.bio || '',
    imageUrl: doc.imageUrl || '',
    bannerUrl: doc.bannerUrl || '',
    updatedAt: doc.updatedAt || null,
  }
}

// School organizer analytics: daily counts for the last 60 days across
// contributions (materials/readings/questions/authored flashcards),
// reviews performed, and new member signups — the UI shows the last 30
// days with the previous 30 as the trend baseline. Dates in the wild
// are ISO strings on some docs and Dates on others, hence $toDate.
async function dailySeries(colName, match, dateExpr, since) {
  const col = await getCollection(colName).catch(() => null)
  if (!col) return {}
  const rows = await col.aggregate([
    { $addFields: { _d: { $toDate: dateExpr } } },
    { $match: { ...match, _d: { $gte: since, $lte: new Date() } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$_d' } }, n: { $sum: 1 } } },
  ]).toArray().catch(() => [])
  const out = {}
  for (const r of rows) out[r._id] = r.n
  return out
}

const statsCache = new Map()

// Organizer analytics for a scope: school = everything, faculty/dept =
// only their course prefixes (plus, for a department, signups carrying
// that department name). Includes a content-type breakdown and the
// top contributors in the window.
async function organizerStats({ prefixes = null, deptName = null } = {}) {
  const dayMs = 86400000
  const now = Date.now()
  const since = new Date(now - 60 * dayMs)
  const courseMatch = prefixes && prefixes.length
    ? { courseCode: { $regex: `^(${prefixes.map(p => String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s`, $options: 'i' } }
    : {}
  const reviewed = { reviewedBy: { $exists: true, $ne: null }, ...courseMatch }
  const [mats, reads, qs, cards, revM, revR, revQ, members] = await Promise.all([
    dailySeries('user_materials', { ...courseMatch }, '$createdAt', since),
    dailySeries('readings', { ...courseMatch }, '$createdAt', since),
    dailySeries('questions', { ...courseMatch }, '$createdAt', since),
    dailySeries('theory_references', { authorEmail: { $exists: true, $ne: null }, ...courseMatch }, '$createdAt', since),
    dailySeries('user_materials', { ...reviewed }, { $ifNull: ['$reviewedAt', '$updatedAt'] }, since),
    dailySeries('readings', { ...reviewed }, { $ifNull: ['$reviewedAt', '$updatedAt'] }, since),
    dailySeries('questions', { ...reviewed }, { $ifNull: ['$reviewedAt', '$updatedAt'] }, since),
    dailySeries('users', deptName ? { department: deptName } : {}, '$createdAt', since),
  ])
  // Contributors active (created something) in the last 30 days, ranked.
  const since30 = new Date(now - 30 * dayMs)
  const counts = new Map()
  const authorAgg = async (colName, expr) => {
    const col = await getCollection(colName).catch(() => null)
    if (!col) return
    const rows = await col.aggregate([
      { $addFields: { _d: { $toDate: '$createdAt' } } },
      { $match: { _d: { $gte: since30 }, ...courseMatch } },
      { $group: { _id: expr, n: { $sum: 1 } } },
    ]).toArray().catch(() => [])
    for (const r of rows) {
      if (!r._id) continue
      const k = String(r._id).toLowerCase()
      counts.set(k, (counts.get(k) || 0) + r.n)
    }
  }
  await Promise.all([
    authorAgg('user_materials', ownerExpr()),
    authorAgg('readings', '$authorEmail'),
    authorAgg('questions', '$authorEmail'),
    authorAgg('theory_references', '$authorEmail'),
  ])
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  let topContributors = top.map(([email, count]) => ({ email, name: '', count }))
  if (top.length) {
    const uCol = await getCollection('users').catch(() => null)
    const docs = uCol ? await uCol.find({ email: { $in: top.map(([e]) => e) } }).project({ email: 1, name: 1 }).toArray().catch(() => []) : []
    const nameBy = {}
    for (const u of docs) nameBy[String(u.email || '').toLowerCase()] = u.name || ''
    topContributors = topContributors.map(t => ({ ...t, name: nameBy[t.email] || '' }))
  }
  const fmt = d => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const days = []
  for (let i = 59; i >= 0; i--) {
    const d = new Date(now - i * dayMs).toISOString().slice(0, 10)
    days.push({
      date: d, label: fmt(d),
      contributions: (mats[d] || 0) + (reads[d] || 0) + (qs[d] || 0) + (cards[d] || 0),
      reviews: (revM[d] || 0) + (revR[d] || 0) + (revQ[d] || 0),
      members: members[d] || 0,
    })
  }
  const sumLast = (arr, k) => arr.reduce((a, d) => a + d[k], 0)
  const cutoff30 = new Date(now - 30 * dayMs).toISOString().slice(0, 10)
  const sumMap30 = (m) => Object.entries(m).reduce((a, [d, n]) => a + (d >= cutoff30 ? n : 0), 0)
  return {
    days: days.slice(30),
    totals: { contributions: sumLast(days.slice(30), 'contributions'), reviews: sumLast(days.slice(30), 'reviews'), members: sumLast(days.slice(30), 'members') },
    prev: { contributions: sumLast(days.slice(0, 30), 'contributions'), reviews: sumLast(days.slice(0, 30), 'reviews'), members: sumLast(days.slice(0, 30), 'members') },
    byType: { materials: sumMap30(mats), readings: sumMap30(reads), questions: sumMap30(qs), flashcards: sumMap30(cards) },
    activeContributors: counts.size,
    topContributors,
  }
}

async function loadDepartmentProfile(code) {
  if (!code) return null
  const col = await getCollection('apex_config').catch(() => null)
  const doc = col ? await col.findOne({ _id: `department_profile:${code}` }).catch(() => null) : null
  if (!doc) return null
  return {
    code: doc.code || code,
    name: doc.name || '',
    tagline: doc.tagline || '',
    bio: doc.bio || '',
    logoUrl: doc.logoUrl || '',
    bannerUrl: doc.bannerUrl || '',
    updatedAt: doc.updatedAt || null,
  }
}

function normCourse(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, ' ').replace(/^([A-Z]+)(\d+)$/, '$1 $2') || null
}

async function pointsOf(email) {
  const me = String(email || '').toLowerCase()
  const [mats, ...revCols] = await Promise.all([
    getCollection('user_materials'),
    getCollection('questions').catch(() => null),
    getCollection('readings').catch(() => null),
  ])
  const reviewMatch = { reviewedBy: me, status: { $ne: 'pending' } }
  const [live, ownReviews, ...otherReviews] = await Promise.all([
    mats.countDocuments({ ...LIVE, isPublic: { $ne: false }, $or: [{ ownerEmail: me }, { uploaderEmail: me }] }).catch(() => 0),
    mats.countDocuments(reviewMatch).catch(() => 0),
    ...revCols.map(c => (c ? c.countDocuments(reviewMatch).catch(() => 0) : Promise.resolve(0))),
  ])
  const reviews = ownReviews + otherReviews.reduce((a, b) => a + b, 0)
  // Approved notes/questions earn the same 10 pts (revCols[0]=questions,
  // revCols[1]=readings) — see /me. Authored flashcards: 2 pts each.
  const [questionsLive, readingsLive, cardsLive] = await Promise.all([
    revCols[0] ? revCols[0].countDocuments({ authorEmail: me, ...LIVE }).catch(() => 0) : Promise.resolve(0),
    revCols[1] ? revCols[1].countDocuments({ authorEmail: me, ...LIVE }).catch(() => 0) : Promise.resolve(0),
    getCollection('theory_references').then(cc => cc.countDocuments({ authorEmail: me, ...LIVE })).catch(() => 0),
  ])
  return (live + readingsLive + questionsLive) * POINTS_PER_MATERIAL + cardsLive * POINTS_PER_FLASHCARD + reviews * POINTS_PER_REVIEW
}

// --- university topic overlays -----------------------------------------
// Universal topics are never mutated by a university organizer. Their
// add/rename/remove lands as a pending overlay doc (university=<key>):
// rename -> fork with baseId, remove -> tombstone (deleted:true), add ->
// own doc with baseId null. A reviewer of the same university approves
// it (see /api/curriculum/overlays); until then only this console sees
// it, annotated. Admins edit the universal doc directly.
function topicBaseIdOf(doc) {
  return doc?.baseId ? String(doc.baseId) : String(doc?.id || doc?._id || '')
}

async function clearPendingForBase(topicsCol, baseId, uni) {
  await topicsCol.deleteMany({ university: uni, baseId, status: 'pending' }).catch(() => {})
}

const normText = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
const topicHit = (needle, hay) => {
  const a = normText(needle), b = normText(hay)
  return !!a && !!b && (a === b || a.includes(b) || b.includes(a))
}

export async function GET(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    // Stats-only request (organizer graphs): computed lazily by the
    // client so the console itself never waits on the aggregations.
    // Cached 60s per scope in-process.
    if (new URL(request.url).searchParams.get('stats') === '1') {
      const [pts, sl] = await Promise.all([pointsOf(user.email), getTierSlots()])
      const { holders } = await computeTierHolders(sl)
      const sc = organizerScope(user, pts, tierOfUser(user, pts, holders))
      if (!sc || !['dept', 'faculty', 'school'].includes(sc.tier)) return NextResponse.json({ error: 'Department, Faculty and School organizers only' }, { status: 403 })
      const key = sc.tier === 'school' ? 'all' : `${sc.tier}:${(sc.prefixes || []).join(',')}`
      const hit = statsCache.get(key)
      if (!hit || Date.now() - hit.at > 60000) {
        const data = await organizerStats({
          prefixes: sc.tier === 'school' ? null : sc.prefixes,
          deptName: sc.tier === 'dept' ? String(user.department || '').trim() || null : null,
        }).catch(() => null)
        statsCache.set(key, { at: Date.now(), data })
      }
      return NextResponse.json({ stats: statsCache.get(key)?.data || null })
    }

    const [points, slots, schoolProfile] = await Promise.all([
      pointsOf(user.email),
      getTierSlots(),
      loadSchoolProfile().catch(() => null),
    ])
    const { holders } = await computeTierHolders(slots)
    const myTier = tierOfUser(user, points, holders)
    const scope = organizerScope(user, points, myTier)
    if (!scope) return NextResponse.json({ error: 'Organizers only — climb from Contributor/Reviewer by earning points, or ask an admin.' }, { status: 403 })

    // Faculty organizers manage their faculty's department list: departments
    // they add join their scope (every level in those departments).
    let facultyDepartments = []
    let facultyKey = null
    if (scope.tier === 'faculty') {
      facultyKey = facultyKeyFor(user)
      const allFaculties = (await loadFacultyDepartments().catch(() => ({ faculties: {} }))).faculties || {}
      facultyDepartments = Array.isArray(allFaculties[facultyKey]) ? allFaculties[facultyKey] : []
      const extraPrefixes = [...new Set(facultyDepartments.flatMap(d => prefixesForProgramme(d.code) || [d.code]))]
      if (extraPrefixes.length) scope.prefixes = [...new Set([...(scope.prefixes || []), ...extraPrefixes])]
    }
    const [coursesCol, curriculumCol, topicsCol, questionsCol, matsCol, readingsCol] = await Promise.all([
      getCollection('courses'), getCollection('curriculum_courses'), getCollection('curriculum_topics'),
      getCollection('questions'), getCollection('user_materials'), getCollection('readings'),
    ])

    const catalogue = await coursesCol.find({}).project({ code: 1, title: 1, color: 1 }).toArray().catch(() => [])
    const extra = await curriculumCol.find({}).project({ code: 1, title: 1 }).toArray().catch(() => [])
    const byCode = new Map()
    for (const c of catalogue) { const code = normCourse(c.code); if (code) byCode.set(code, { code, title: c.title || code, color: c.color || null, origin: 'core' }) }
    for (const c of extra) {
      const code = normCourse(c.code)
      if (code && !byCode.has(code)) byCode.set(code, { code, title: c.title || code, color: null, origin: 'added' })
    }
    const scopedCodes = [...byCode.keys()].filter(code => courseInScope(code, scope))

    const [topicDocs, qAgg, mAgg, rDocs] = await Promise.all([
      topicsCol.find({ courseCode: { $in: scopedCodes } }).sort({ order: 1 }).toArray().catch(() => []),
      questionsCol.aggregate([
        { $match: { ...LIVE, courseCode: { $in: scopedCodes } } },
        { $group: { _id: { code: '$courseCode', section: '$section' }, n: { $sum: 1 } } },
      ]).toArray().catch(() => []),
      matsCol.aggregate([
        { $match: { ...LIVE, isPublic: { $ne: false }, courseCode: { $in: scopedCodes } } },
        { $group: { _id: { code: '$courseCode', topic: '$topic' }, n: { $sum: 1 } } },
      ]).toArray().catch(() => []),
      readingsCol.find({ ...LIVE, courseCode: { $in: scopedCodes } }).project({ courseCode: 1, title: 1 }).limit(3000).toArray().catch(() => []),
    ])

    // Topics as this organizer's university sees them: universal base
    // with their approved overlays applied, pending proposals annotated.
    const uni = user.admin ? null : userUniversityOf(user)
    const rawByCode = {}
    for (const t of topicDocs) {
      const code = normCourse(t.courseCode)
      if (!code) continue
      ;(rawByCode[code] = rawByCode[code] || []).push(t)
    }
    const topicsByCode = {}
    for (const code of Object.keys(rawByCode)) {
      topicsByCode[code] = effectiveTopics(rawByCode[code], uni, { includePending: true }).map(t => ({
        id: String(t._id),
        logicalId: t.logicalId || t.id || null,
        title: t.title || '',
        order: t.order ?? null,
        overlay: t.overlay || null,
        pendingOnly: !!t.pendingOnly,
        pendingTitle: t.pendingTitle || null,
        pendingDeleted: !!t.pendingDeleted,
        pendingId: t.pendingId || null,
      }))
    }
    const qSections = {}, mTopics = {}, counts = {}
    for (const code of scopedCodes) counts[code] = { questions: 0, materials: 0, readings: 0 }
    for (const r of qAgg) {
      const code = normCourse(r._id?.code); if (!code) continue
      counts[code].questions += r.n
      ;(qSections[code] = qSections[code] || []).push(r._id?.section)
    }
    for (const r of mAgg) {
      const code = normCourse(r._id?.code); if (!code) continue
      counts[code].materials += r.n
      ;(mTopics[code] = mTopics[code] || []).push(r._id?.topic)
    }
    const rTitles = {}
    for (const r of rDocs) {
      const code = normCourse(r.courseCode); if (!code) continue
      counts[code].readings++
      ;(rTitles[code] = rTitles[code] || []).push(r.title)
    }

    const courses = scopedCodes.sort().map(code => {
      const meta = byCode.get(code)
      const topics = (topicsByCode[code] || []).map(t => ({
        ...t,
        empty: !(qSections[code] || []).some(s => topicHit(t.title, s))
          && !(mTopics[code] || []).some(s => topicHit(t.title, s))
          && !(rTitles[code] || []).some(s => topicHit(t.title, s)),
      }))
      return { ...meta, color: meta.color || colorFor(code), counts: counts[code], topics }
    })

    // People under this organizer: contributors/reviewers in scope.
    const usersCol = await getCollection('users')
    const peopleDocs = await usersCol.find({ $or: [{ role: { $in: ['editor', 'official', 'admin'] } }, { admin: true }] })
      .project({ email: 1, name: 1, role: 1, admin: 1, department: 1, level: 1, avatar: 1, avatarConfig: 1 }).limit(300).toArray().catch(() => [])
    const inPeopleScope = (p) => {
      if (!scope.prefixes) return true
      const prefixes = prefixesForProgramme(programmeCodeOf(p.department) || '')
      if (!prefixes || !prefixes.some(x => scope.prefixes.includes(x))) return false
      if (scope.digit) {
        const m = String(p.level || '').match(/(\d)/)
        if (m && m[0] !== scope.digit) return false
      }
      return true
    }
    const people = peopleDocs.filter(inPeopleScope)

    const emails = people.map(p => String(p.email || '').toLowerCase())
    // Only the visible people's docs — grouping the whole bank to render
    // a handful of rows is what made this endpoint crawl.
    const [matCounts, readingCounts, questionCounts, cardCounts, revCounts] = emails.length ? await Promise.all([
      matsCol.aggregate([
        { $match: { ...LIVE, isPublic: { $ne: false }, $or: [{ ownerEmail: { $in: emails } }, { uploaderEmail: { $in: emails } }] } },
        { $group: { _id: ownerExpr(), n: { $sum: 1 } } },
      ]).toArray().catch(() => []),
      readingsCol.aggregate([
        { $match: { ...LIVE, authorEmail: { $in: emails } } },
        { $group: { _id: '$authorEmail', n: { $sum: 1 } } },
      ]).toArray().catch(() => []),
      questionsCol.aggregate([
        { $match: { ...LIVE, authorEmail: { $in: emails } } },
        { $group: { _id: '$authorEmail', n: { $sum: 1 } } },
      ]).toArray().catch(() => []),
      getCollection('theory_references').then(cc => cc.aggregate([
        { $match: { ...LIVE, authorEmail: { $in: emails } } },
        { $group: { _id: '$authorEmail', n: { $sum: 1 } } },
      ]).toArray()).catch(() => []),
      (async () => {
        const out = {}
        const aggs = await Promise.all([questionsCol, readingsCol, matsCol].map(c => c.aggregate([
          { $match: { reviewedBy: { $in: emails }, status: { $ne: 'pending' } } },
          { $group: { _id: '$reviewedBy', n: { $sum: 1 } } },
        ]).toArray().catch(() => [])))
        for (const agg of aggs) for (const r of agg) out[String(r._id).toLowerCase()] = (out[String(r._id).toLowerCase()] || 0) + r.n
        return out
      })(),
    ]) : [[], [], [], [], {}]
    const liveBy = {}
    for (const r of [...matCounts, ...readingCounts, ...questionCounts]) {
      if (!r._id) continue
      const key = String(r._id).toLowerCase()
      liveBy[key] = (liveBy[key] || 0) + r.n
    }
    const cardsBy = {}
    for (const r of cardCounts) {
      if (!r._id) continue
      const key = String(r._id).toLowerCase()
      cardsBy[key] = (cardsBy[key] || 0) + r.n
    }

    const pendingEdits = courses.reduce((n, c) => n + c.topics.filter(t => t.pendingOnly || t.pendingTitle || t.pendingDeleted).length, 0)

    // Department front profile (logo etc.) for this organizer's own
    // department, plus organizer-assigned tasks visible in scope.
    const deptCode = programmeCodeOf(user.department) || null
    const departmentProfile = deptCode ? await loadDepartmentProfile(deptCode).catch(() => null) : null
    let organizerTasks = null
    if (['dept', 'faculty', 'school'].includes(scope.tier)) {
      const tCol = await getCollection('organizer_tasks').catch(() => null)
      if (tCol) {
        const meLower = String(user.email || '').toLowerCase()
        const match = scope.tier === 'school'
          ? {}
          : { $or: [{ prefixes: { $in: scope.prefixes || [] } }, { createdBy: meLower }, { assigneeEmail: meLower }] }
        const docs = await tCol.find(match).sort({ createdAt: -1 }).limit(60).toArray().catch(() => [])
        organizerTasks = docs.map(t => ({
          id: String(t._id), title: t.title, details: t.details || '', courseCode: t.courseCode || null,
          assigneeEmail: t.assigneeEmail || null, assigneeName: t.assigneeName || '',
          createdBy: t.createdBy, createdByName: t.createdByName || '', status: t.status,
          dueAt: t.dueAt || null, createdAt: t.createdAt, completedBy: t.completedBy || null,
        }))
      }
    }

    // School organizer workspace: every faculty with its departments.
    // (Activity stats are served separately via ?stats=1 — computing
    // them here made the whole console wait ~10s before first paint.)
    let allFaculties = null
    const stats = null
    if (scope.tier === 'school') {
      const fd = await loadFacultyDepartments().catch(() => ({ faculties: {}, names: {} }))
      const names = fd.names || {}
      const facultiesMap = { ...(fd.faculties || {}) }
      // Before anyone customises it, the built-in Sciences faculty
      // (facultyKeyFor's default bucket) is what faculty organizers use.
      if (!Object.keys(facultiesMap).length) {
        const SCIENCE_NAMES = { COS: 'Computer Science', CSC: 'Computer Science', ICT: 'Information & Communication Technology', IFT: 'Information Technology', CYB: 'Cyber Security', MTH: 'Mathematics', STA: 'Statistics', PHY: 'Physics', CHM: 'Chemistry' }
        facultiesMap.sciences = FACULTY_SCIENCES.map(code => ({ code, name: SCIENCE_NAMES[code] || code }))
      }
      allFaculties = Object.keys(facultiesMap).sort((a, b) =>
        (a === 'sciences' ? -1 : b === 'sciences' ? 1 : a.localeCompare(b))
      ).map(key => ({
        key,
        name: names[key] || (key === 'sciences' ? 'Sciences' : key),
        departments: Array.isArray(facultiesMap[key]) ? facultiesMap[key] : [],
      }))
{}    }
    return NextResponse.json({
      tier: scope.tier,
      tierLabel: TIER_LABEL[scope.tier],
      scopeLabel: scope.label,
      university: uni,
      canEditTopics: !!user.admin || !!uni,
      pendingEdits,
      canAddCourse: scope.tier === 'dept' || scope.tier === 'faculty' || scope.tier === 'school',
      facultyKey,
      facultyDepartments,
      allFaculties,
      stats,
      schoolProfile,
      departmentProfile,
      departmentCode: deptCode,
      organizerTasks,
      manageable: manageableFor(scope.tier),
      slots: ORGANIZER_ORDER.map(t => ({ tier: t, slots: slots[t], holders: holders[t]?.size || 0, min: STANDARD_MIN_SLOTS[t] })),
      myPoints: points,
      email: String(user.email || '').toLowerCase(),
      courses,
      people: people.map(p => {
        const email = String(p.email || '').toLowerCase()
        const contributions = liveBy[email] || 0
        const reviews = revCounts[email] || 0
        const pts = contributions * POINTS_PER_MATERIAL + (cardsBy[email] || 0) * POINTS_PER_FLASHCARD + reviews * POINTS_PER_REVIEW
        const resolvedAvatar = resolveUserAvatar(p)
        return {
          email, name: p.name || '', role: p.role || 'student', admin: !!p.admin,
          department: p.department || '', level: p.level || '',
          authorAvatar: resolvedAvatar.kind !== 'none' ? resolvedAvatar.url : null,
          contributions, reviews,
          points: pts,
          tier: tierOfUser(p, pts, holders),
        }
      }).sort((a, b) => b.points - a.points),
    })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await request.json().catch(() => ({}))
    const { action } = body || {}
    const me = String(user.email).toLowerCase()
    const now = new Date().toISOString()

    // Completing an assigned task is open to the assignee (a plain
    // contributor) — handled before the organizer-scope gate below.
    if (action === 'complete-task') {
      let oid
      try { oid = new ObjectId(String(body.id || '')) } catch { return NextResponse.json({ error: 'Invalid id' }, { status: 400 }) }
      const tCol = await getCollection('organizer_tasks')
      const task = await tCol.findOne({ _id: oid })
      if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 })
      if (task.status !== 'open') return NextResponse.json({ error: 'This task is already closed' }, { status: 409 })
      if (String(task.assigneeEmail || '').toLowerCase() !== me && String(task.createdBy || '').toLowerCase() !== me && !user.admin) {
        return NextResponse.json({ error: 'Only the assigned person (or the organizer who set it) can complete this task' }, { status: 403 })
      }
      await tCol.updateOne({ _id: oid }, { $set: { status: 'done', completedBy: me, completedAt: now, updatedAt: now } })
      if (String(task.createdBy || '').toLowerCase() !== me) {
        notifyUser(task.createdBy, { type: 'contribute', title: 'Task done ✓', message: `${task.title} — marked complete`, link: '/contributors' }).catch(() => {})
      }
      return NextResponse.json({ success: true })
    }

    const [points, slotsNow] = await Promise.all([pointsOf(user.email), getTierSlots()])
    const { holders } = await computeTierHolders(slotsNow)
    const scope = organizerScope(user, points, tierOfUser(user, points, holders))
    if (!scope) return NextResponse.json({ error: 'Organizers only' }, { status: 403 })

    // Slots: a tier may only make more room for tiers BELOW it (floors = standard minimums).
    if (action === 'set-slots') {
      const manageable = manageableFor(scope.tier)
      const req = body.slots && typeof body.slots === 'object' ? body.slots : {}
      const next = { ...slotsNow }
      for (const t of Object.keys(req)) {
        if (!ORGANIZER_ORDER.includes(t)) continue
        if (!manageable.includes(t)) return NextResponse.json({ error: 'You can only set slots for levels below you' }, { status: 403 })
        const n = Math.floor(Number(req[t]))
        if (Number.isFinite(n)) next[t] = Math.max(STANDARD_MIN_SLOTS[t], Math.min(999, n))
      }
      const col = await getCollection('apex_config')
      await col.updateOne({ _id: 'tier_slots' }, { $set: { slots: next, updatedBy: me, updatedAt: now } }, { upsert: true })
      return NextResponse.json({ success: true, slots: next })
    }

    // Faculty departments: a Faculty organizer adds/removes departments in
    // their faculty; their courses (every level) then join the faculty scope.
    // The School organizer oversees all of it.
    if (action === 'add-faculty-department' || action === 'remove-faculty-department') {
      if (!(scope.tier === 'faculty' || scope.tier === 'school')) return NextResponse.json({ error: 'Only Faculty organizers manage faculty departments' }, { status: 403 })
      const key = scope.tier === 'school' ? String(body.facultyKey || 'sciences').trim().slice(0, 40) || 'sciences' : facultyKeyFor(user)
      const code = String(body.code || '').toUpperCase().trim().replace(/\s+/g, '')
      if (!/^[A-Z]{2,5}$/.test(code)) return NextResponse.json({ error: 'Department code looks wrong — use e.g. AGR' }, { status: 400 })
      const col = await getCollection('apex_config')
      const doc = await col.findOne({ _id: 'faculty_departments' }).catch(() => null)
      const faculties = doc?.faculties && typeof doc.faculties === 'object' ? { ...doc.faculties } : {}
      let list = Array.isArray(faculties[key]) ? [...faculties[key]] : []
      // Mirror the GET default: with no config doc yet, sciences starts
      // from the built-in bucket so removals don't silently wipe it.
      if (!doc && key === 'sciences' && !list.length) {
        const SCIENCE_NAMES = { COS: 'Computer Science', CSC: 'Computer Science', ICT: 'Information & Communication Technology', IFT: 'Information Technology', CYB: 'Cyber Security', MTH: 'Mathematics', STA: 'Statistics', PHY: 'Physics', CHM: 'Chemistry' }
        list = FACULTY_SCIENCES.map(code => ({ code, name: SCIENCE_NAMES[code] || code }))
      }
      if (action === 'add-faculty-department') {
        const name = String(body.name || '').trim().slice(0, 120)
        if (name.length < 3) return NextResponse.json({ error: 'Give the department a name' }, { status: 400 })
        if (list.some(d => d.code === code)) return NextResponse.json({ error: `${code} is already in this faculty` }, { status: 409 })
        list.push({ code, name })
      } else {
        list = list.filter(d => d.code !== code)
      }
      faculties[key] = list
      await col.updateOne({ _id: 'faculty_departments' }, { $set: { faculties, updatedBy: me, updatedAt: now } }, { upsert: true })
      return NextResponse.json({ success: true, facultyKey: key, departments: list })
    }

    // School identity: the school front profile (name, tagline, bio,
    // logo + banner images), managed by the School organizer only.
    if (action === 'set-school-profile') {
      if (scope.tier !== 'school') return NextResponse.json({ error: 'Only the School organizer manages the school identity' }, { status: 403 })
      const patch = {}
      for (const [field, limit] of [['name', 120], ['tagline', 160], ['bio', 600], ['imageUrl', 1000], ['bannerUrl', 1000]]) {
        if (body[field] !== undefined) patch[field] = String(body[field] || '').trim().slice(0, limit)
      }
      for (const f of ['imageUrl', 'bannerUrl']) {
        if (patch[f] && !/^https?:\/\//.test(patch[f])) return NextResponse.json({ error: 'Image link must start with http(s)://' }, { status: 400 })
      }
      if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to save' }, { status: 400 })
      const col = await getCollection('apex_config')
      await col.updateOne({ _id: 'school_profile' }, { $set: { ...patch, updatedBy: me, updatedAt: now } }, { upsert: true })
      return NextResponse.json({ success: true })
    }

    // Faculty structure (School organizer): create / rename / remove
    // faculties. Departments inside a faculty are managed by
    // add/remove-faculty-department above.
    if (action === 'add-faculty' || action === 'rename-faculty' || action === 'remove-faculty') {
      if (scope.tier !== 'school') return NextResponse.json({ error: 'Only the School organizer manages faculties' }, { status: 403 })
      const slug = String(body.facultyKey || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
      const displayName = String(body.name || '').trim().slice(0, 80)
      if (!slug) return NextResponse.json({ error: 'Give the faculty a name' }, { status: 400 })
      const col = await getCollection('apex_config')
      const doc = await col.findOne({ _id: 'faculty_departments' }).catch(() => null)
      const faculties = doc?.faculties && typeof doc.faculties === 'object' ? { ...doc.faculties } : {}
      const names = doc?.facultyNames && typeof doc.facultyNames === 'object' ? { ...doc.facultyNames } : {}
      if (action === 'add-faculty') {
        if (displayName.length < 3) return NextResponse.json({ error: 'Give the faculty a name' }, { status: 400 })
        if (!Array.isArray(faculties[slug])) faculties[slug] = []
        names[slug] = displayName
      } else if (action === 'rename-faculty') {
        if (displayName.length < 3) return NextResponse.json({ error: 'Give the faculty a name' }, { status: 400 })
        if (!Array.isArray(faculties[slug]) && !names[slug]) return NextResponse.json({ error: 'Faculty not found' }, { status: 404 })
        names[slug] = displayName
      } else {
        delete faculties[slug]
        delete names[slug]
      }
      await col.updateOne({ _id: 'faculty_departments' }, { $set: { faculties, facultyNames: names, updatedBy: me, updatedAt: now } }, { upsert: true })
      return NextResponse.json({ success: true, facultyKey: slug })
    }

    // Change a reading's cover page (book covers etc.): the author, an
    // admin, the School Organizer, or an organizer whose scope
    // includes the reading's course.
    if (action === 'set-reading-cover') {
      let oid
      try { oid = new ObjectId(String(body.id || '')) } catch { return NextResponse.json({ error: 'Invalid id' }, { status: 400 }) }
      const coverUrl = String(body.coverUrl || '').trim().slice(0, 1000)
      if (coverUrl && !/^https?:\/\//.test(coverUrl) && !coverUrl.startsWith('/')) return NextResponse.json({ error: 'Cover link must start with http(s):// or /' }, { status: 400 })
      const rCol = await getCollection('readings')
      const doc = await rCol.findOne({ _id: oid })
      if (!doc) return NextResponse.json({ error: 'Reading not found' }, { status: 404 })
      const isAuthor = String(doc.authorEmail || '').toLowerCase() === me
      if (!isAuthor && !user.admin && scope.tier !== 'school') {
        if (doc.courseCode && !courseInScope(doc.courseCode, scope)) return NextResponse.json({ error: 'That reading is outside your scope' }, { status: 403 })
      }
      await rCol.updateOne({ _id: oid }, { $set: { coverUrl: coverUrl || null, updatedAt: now } })
      return NextResponse.json({ success: true })
    }

    // Department front profile (logo, tagline, bio): the Department
    // organizer owns their own department's; faculty/school organizers
    // may set any department in their scope.
    if (action === 'set-department-profile') {
      if (!['dept', 'faculty', 'school'].includes(scope.tier)) return NextResponse.json({ error: 'Department, Faculty and School organizers manage department profiles' }, { status: 403 })
      const ownCode = programmeCodeOf(user.department) || null
      const code = String(body.code || ownCode || '').toUpperCase().trim().replace(/\s+/g, '')
      if (!/^[A-Z]{2,5}$/.test(code)) return NextResponse.json({ error: 'Pick a department code first (e.g. CSC)' }, { status: 400 })
      if (scope.tier === 'dept' && code !== ownCode) return NextResponse.json({ error: 'You can only edit your own department profile' }, { status: 403 })
      if (scope.tier === 'faculty') {
        const pfx = prefixesForProgramme(code) || [code]
        if (!pfx.some(p => (scope.prefixes || []).includes(p))) return NextResponse.json({ error: 'That department is outside your faculty' }, { status: 403 })
      }
      const patch = {}
      for (const [field, limit] of [['name', 120], ['tagline', 160], ['bio', 600], ['logoUrl', 1000], ['bannerUrl', 1000]]) {
        if (body[field] !== undefined) patch[field] = String(body[field] || '').trim().slice(0, limit)
      }
      for (const f of ['logoUrl', 'bannerUrl']) {
        if (patch[f] && !/^https?:\/\//.test(patch[f])) return NextResponse.json({ error: 'Image link must start with http(s)://' }, { status: 400 })
      }
      if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to save' }, { status: 400 })
      const col = await getCollection('apex_config')
      await col.updateOne({ _id: `department_profile:${code}` }, { $set: { ...patch, code, updatedBy: me, updatedAt: now } }, { upsert: true })
      return NextResponse.json({ success: true })
    }

    // Organizer-assigned tasks: dish out work to the department —
    // optionally pinned to a course and/or a specific person.
    if (action === 'create-task' || action === 'cancel-task') {
      if (!['dept', 'faculty', 'school'].includes(scope.tier)) return NextResponse.json({ error: 'Department, Faculty and School organizers assign tasks' }, { status: 403 })
      const tCol = await getCollection('organizer_tasks')
      if (action === 'cancel-task') {
        let oid
        try { oid = new ObjectId(String(body.id || '')) } catch { return NextResponse.json({ error: 'Invalid id' }, { status: 400 }) }
        const task = await tCol.findOne({ _id: oid })
        if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 })
        if (String(task.createdBy || '').toLowerCase() !== me && scope.tier !== 'school' && !user.admin) {
          return NextResponse.json({ error: 'Only the organizer who set this task can close it' }, { status: 403 })
        }
        await tCol.updateOne({ _id: oid }, { $set: { status: 'cancelled', updatedAt: now } })
        return NextResponse.json({ success: true })
      }
      const title = String(body.title || '').trim().slice(0, 140)
      if (title.length < 5) return NextResponse.json({ error: 'Give the task a clear title (at least 5 characters)' }, { status: 400 })
      const details = String(body.details || '').trim().slice(0, 600)
      let courseCode = null
      if (body.courseCode) {
        courseCode = normCourse(body.courseCode)
        if (!courseCode || !courseInScope(courseCode, scope)) return NextResponse.json({ error: 'That course is outside your scope' }, { status: 403 })
      }
      const assigneeEmail = body.assigneeEmail ? String(body.assigneeEmail).trim().toLowerCase().slice(0, 120) : null
      if (assigneeEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(assigneeEmail)) return NextResponse.json({ error: 'Assignee email looks wrong' }, { status: 400 })
      let assigneeName = ''
      if (assigneeEmail) {
        const uCol = await getCollection('users').catch(() => null)
        const u = uCol ? await uCol.findOne({ email: assigneeEmail }).catch(() => null) : null
        assigneeName = u?.name || ''
      }
      let dueAt = null
      if (body.dueAt) {
        const d = new Date(body.dueAt)
        if (isNaN(d.getTime())) return NextResponse.json({ error: 'Due date looks wrong' }, { status: 400 })
        dueAt = d.toISOString()
      }
      const programmeCode = programmeCodeOf(user.department) || (courseCode ? deptOf(courseCode) : null) || 'GENERAL'
      const prefixes = prefixesForProgramme(programmeCode) || (courseCode ? [courseCode.split(' ')[0]] : [])
      const doc = {
        title, details, courseCode, programmeCode, prefixes,
        assigneeEmail, assigneeName,
        createdBy: me, createdByName: user.name || '',
        status: 'open', dueAt, createdAt: now, updatedAt: now,
        completedBy: null, completedAt: null,
      }
      const ins = await tCol.insertOne(doc)
      if (assigneeEmail) {
        notifyUser(assigneeEmail, { type: 'contribute', title: 'New task assigned to you', message: `${title}${courseCode ? ` · ${courseCode}` : ''}`, link: '/contributors' }).catch(() => {})
      }
      return NextResponse.json({ success: true, id: String(ins.insertedId) })
    }

    const coursesCol = await getCollection('courses')
    const curriculumCol = await getCollection('curriculum_courses')
    const topicsCol = await getCollection('curriculum_topics')

    // University overlay identity for topic edits. Admins edit the
    // universal docs directly; everyone else needs a school on their
    // profile — without one there is no university to scope to.
    const isAdminUser = !!user.admin
    const actorUni = isAdminUser ? null : userUniversityOf(user)
    const noSchool = () => NextResponse.json({ error: 'Set your school in your profile first — topic edits are scoped to your university.' }, { status: 400 })

    if (action === 'add-course') {
      if (!(scope.tier === 'dept' || scope.tier === 'faculty' || scope.tier === 'school')) return NextResponse.json({ error: 'Only Department, Faculty and School organizers can add courses' }, { status: 403 })
      const code = normCourse(body.code)
      const title = String(body.title || '').trim().slice(0, 200)
      if (!code || !/^[A-Z]{2,4} \d{3}$/.test(code)) return NextResponse.json({ error: 'Code looks wrong — use e.g. COS 204' }, { status: 400 })
      if (title.length < 3) return { error: 'Give the course a title' } && NextResponse.json({ error: 'Give the course a title' }, { status: 400 })
      if (!courseInScope(code, scope)) return NextResponse.json({ error: `${code} is outside your scope` }, { status: 403 })
      const dupe = await coursesCol.findOne({ code: { $in: [code, code.replace(' ', '')] } })
      if (dupe) return NextResponse.json({ error: `${code} already exists` }, { status: 409 })
      await coursesCol.insertOne({ code, title, color: colorFor(code), origin: 'organizer', addedBy: me, createdAt: now, updatedAt: now })
      await curriculumCol.insertOne({
        programmeCode: deptOf(code), code, title,
        level: `${code.match(/\d/)[0]}00 Level`, core: true, origin: 'organizer',
        addedBy: me, university: null, semester: null, units: null, createdAt: now, updatedAt: now,
      }).catch(() => {})
      return NextResponse.json({ success: true, code })
    }

    if (action === 'rename-course') {
      const code = normCourse(body.code)
      const title = String(body.title || '').trim().slice(0, 200)
      if (!code || title.length < 3) return NextResponse.json({ error: 'Give the course a title' }, { status: 400 })
      if (!courseInScope(code, scope)) return NextResponse.json({ error: 'Outside your scope' }, { status: 403 })
      await coursesCol.updateOne({ code }, { $set: { title, updatedAt: now } })
      await curriculumCol.updateMany({ code }, { $set: { title, updatedAt: now } })
      return NextResponse.json({ success: true })
    }

    if (action === 'remove-course') {
      const code = normCourse(body.code)
      if (!code || !courseInScope(code, scope)) return NextResponse.json({ error: 'Outside your scope' }, { status: 403 })
      await coursesCol.deleteOne({ code })
      await curriculumCol.deleteMany({ code })
      await topicsCol.deleteMany({ courseCode: { $in: [code, code.replace(' ', '')] } })
      return NextResponse.json({ success: true })
    }

    if (action === 'add-topic') {
      const code = normCourse(body.code)
      const title = String(body.title || '').trim().slice(0, 200)
      if (!code || title.length < 3) return NextResponse.json({ error: 'Give the topic a title' }, { status: 400 })
      if (!courseInScope(code, scope)) return NextResponse.json({ error: 'Outside your scope' }, { status: 403 })
      if (!isAdminUser && !actorUni) return noSchool()
      const raw = await topicsCol.find({ courseCode: code }).sort({ order: 1 }).toArray().catch(() => [])
      const eff = effectiveTopics(raw, actorUni)
      if (eff.some(t => String(t.title || '').trim().toLowerCase() === title.toLowerCase())) {
        return NextResponse.json({ error: 'That topic already exists' }, { status: 409 })
      }
      const order = eff.reduce((m, t) => Math.max(m, Number.isFinite(t.order) ? t.order : 0), 0) + 1
      if (isAdminUser) {
        await topicsCol.insertOne({ courseCode: code, id: `organizer-${Date.now().toString(36)}`, title, order, origin: 'organizer', university: null, status: 'approved', authorEmail: me, createdAt: now, updatedAt: now })
        return NextResponse.json({ success: true })
      }
      await topicsCol.insertOne({
        courseCode: code, id: `${actorUni}-${Date.now().toString(36)}`, title, order,
        origin: actorUni, university: actorUni, baseId: null, status: 'pending',
        authorEmail: me, createdAt: now, updatedAt: now,
      })
      return NextResponse.json({ success: true, pending: true })
    }

    if (action === 'rename-topic' || action === 'remove-topic' || action === 'reset-topic') {
      let oid
      try { oid = new ObjectId(String(body.topicId || '')) } catch { return NextResponse.json({ error: 'Invalid topic id' }, { status: 400 }) }
      const doc = await topicsCol.findOne({ _id: oid })
      if (!doc) return NextResponse.json({ error: 'Topic not found' }, { status: 404 })
      if (!courseInScope(normCourse(doc.courseCode), scope)) return NextResponse.json({ error: 'Outside your scope' }, { status: 403 })

      if (isAdminUser) {
        if (action === 'reset-topic') {
          if (!doc.university) return NextResponse.json({ error: 'Admins edit universal topics directly — nothing to reset' }, { status: 400 })
          await topicsCol.deleteMany({ university: doc.university, baseId: topicBaseIdOf(doc) })
          return NextResponse.json({ success: true, reset: true })
        }
        if (action === 'remove-topic') {
          await topicsCol.deleteOne({ _id: oid })
          return NextResponse.json({ success: true })
        }
        const title = String(body.title || '').trim().slice(0, 200)
        if (title.length < 3) return NextResponse.json({ error: 'Give the topic a title' }, { status: 400 })
        await topicsCol.updateOne({ _id: oid }, { $set: { title, updatedAt: now } })
        return NextResponse.json({ success: true })
      }

      if (!actorUni) return noSchool()
      if (doc.university && doc.university !== actorUni) {
        return NextResponse.json({ error: 'That topic belongs to another university' }, { status: 403 })
      }
      const baseId = topicBaseIdOf(doc)

      if (action === 'reset-topic') {
        // Drop this university's fork/tombstone for the topic — the
        // universal version (or, for a university-added topic, the
        // topic itself with no pending proposal) shows again. A
        // pending addition being reset is simply cancelled.
        if (doc.status === 'pending' && !doc.baseId) {
          await topicsCol.deleteOne({ _id: oid })
          return NextResponse.json({ success: true, reset: true })
        }
        await topicsCol.deleteMany({ university: actorUni, baseId })
        return NextResponse.json({ success: true, reset: true })
      }

      // Editing/cancelling own pending proposal: in place, still pending.
      if (doc.status === 'pending') {
        if (action === 'remove-topic') {
          await topicsCol.deleteOne({ _id: oid })
          return NextResponse.json({ success: true, pending: true })
        }
        const title = String(body.title || '').trim().slice(0, 200)
        if (title.length < 3) return NextResponse.json({ error: 'Give the topic a title' }, { status: 400 })
        await topicsCol.updateOne({ _id: oid }, { $set: { title, updatedAt: now } })
        return NextResponse.json({ success: true, pending: true })
      }

      // Approved universal topic, approved fork, or own approved topic:
      // propose a new pending overlay — one pending proposal per topic
      // per university (a removal supersedes a pending rename and v.v.).
      await clearPendingForBase(topicsCol, baseId, actorUni)
      const editsUniDoc = !!doc.university && !doc.baseId
      const overlayDoc = {
        courseCode: normCourse(doc.courseCode),
        order: doc.order ?? null,
        sectionId: doc.sectionId || null,
        level: doc.level || null,
        baseId,
        forksDocId: editsUniDoc ? String(doc._id) : null,
        university: actorUni,
        origin: actorUni,
        status: 'pending',
        authorEmail: me,
        createdAt: now,
        updatedAt: now,
      }
      if (action === 'remove-topic') {
        await topicsCol.insertOne({ ...overlayDoc, id: `${baseId}__${actorUni}__delp`, title: doc.title || '', deleted: true })
        return NextResponse.json({ success: true, pending: true })
      }
      const title = String(body.title || '').trim().slice(0, 200)
      if (title.length < 3) return NextResponse.json({ error: 'Give the topic a title' }, { status: 400 })
      await topicsCol.insertOne({ ...overlayDoc, id: `${baseId}__${actorUni}__p`, title })
      return NextResponse.json({ success: true, pending: true })
    }

    if (action === 'message') {
      const email = String(body.email || '').toLowerCase()
      const message = String(body.message || '').trim().slice(0, 500)
      if (!email || message.length < 3) return NextResponse.json({ error: 'Write a message first' }, { status: 400 })
      if (email === me) return NextResponse.json({ error: 'You cannot message yourself' }, { status: 400 })
      const usersCol = await getCollection('users')
      const target = await usersCol.findOne({ email }).catch(() => null)
      if (!target) return NextResponse.json({ error: 'Person not found' }, { status: 404 })
      if (scope.prefixes) {
        const prefixes = prefixesForProgramme(programmeCodeOf(target.department) || '')
        const inScope = prefixes && prefixes.some(x => scope.prefixes.includes(x))
        const lvl = String(target.level || '').match(/(\d)/)?.[0]
        if (!inScope || (scope.digit && lvl && lvl !== scope.digit)) return NextResponse.json({ error: 'That person is outside your scope' }, { status: 403 })
      }
      notifyUser(email, { type: 'contribute', title: `Message from your ${TIER_LABEL[scope.tier]}`, message, link: '/contributors' }).catch(() => {})
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Bad action' }, { status: 400 })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
