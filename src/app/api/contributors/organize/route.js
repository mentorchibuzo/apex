import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { notifyUser } from '@/lib/notify'
import { colorFor } from '@/lib/plan-colors'
import {
  POINTS_PER_MATERIAL, POINTS_PER_REVIEW, organizerScope, courseInScope, programmeCodeOf,
  prefixesForProgramme, deptOf, ownerExpr, getTierSlots, computeTierHolders, tierOfUser,
  ORGANIZER_ORDER, STANDARD_MIN_SLOTS,
} from '@/lib/contributor-tasks'
import { resolveUserAvatar } from '@/lib/dice-avatar'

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
  return doc?.faculties && typeof doc.faculties === 'object' ? doc.faculties : {}
}

async function loadSchoolProfile() {
  const col = await getCollection('apex_config').catch(() => null)
  const doc = col ? await col.findOne({ _id: 'school_profile' }).catch(() => null) : null
  if (!doc || (!doc.name && !doc.imageUrl)) return null
  return { name: doc.name || '', imageUrl: doc.imageUrl || '' }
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
  const live = await mats.countDocuments({ ...LIVE, isPublic: { $ne: false }, $or: [{ ownerEmail: me }, { uploaderEmail: me }] }).catch(() => 0)
  let reviews = await mats.countDocuments({ reviewedBy: me, status: { $ne: 'pending' } }).catch(() => 0)
  for (const c of revCols) if (c) reviews += await c.countDocuments({ reviewedBy: me, status: { $ne: 'pending' } }).catch(() => 0)
  return live * POINTS_PER_MATERIAL + reviews * POINTS_PER_REVIEW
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
    const points = await pointsOf(user.email)
    const slots = await getTierSlots()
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
      const allFaculties = await loadFacultyDepartments().catch(() => ({}))
      facultyDepartments = Array.isArray(allFaculties[facultyKey]) ? allFaculties[facultyKey] : []
      const extraPrefixes = [...new Set(facultyDepartments.flatMap(d => prefixesForProgramme(d.code) || [d.code]))]
      if (extraPrefixes.length) scope.prefixes = [...new Set([...(scope.prefixes || []), ...extraPrefixes])]
    }
    const schoolProfile = await loadSchoolProfile().catch(() => null)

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
      topicsCol.find({ courseCode: { $in: scopedCodes } }).sort({ order: 1 }).project({ courseCode: 1, title: 1, order: 1 }).toArray().catch(() => []),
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

    const topicsByCode = {}
    for (const t of topicDocs) {
      const code = normCourse(t.courseCode)
      if (!code) continue
      ;(topicsByCode[code] = topicsByCode[code] || []).push({ id: String(t._id), title: t.title || '', order: t.order ?? null })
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
    const [matCounts, revCounts] = await Promise.all([
      matsCol.aggregate([
        { $match: { ...LIVE, isPublic: { $ne: false } } },
        { $group: { _id: ownerExpr(), n: { $sum: 1 } } },
      ]).toArray().catch(() => []),
      (async () => {
        const out = {}
        for (const c of [questionsCol, readingsCol, matsCol]) {
          const agg = await c.aggregate([
            { $match: { reviewedBy: { $ne: null }, status: { $ne: 'pending' } } },
            { $group: { _id: '$reviewedBy', n: { $sum: 1 } } },
          ]).toArray().catch(() => [])
          for (const r of agg) out[String(r._id).toLowerCase()] = (out[String(r._id).toLowerCase()] || 0) + r.n
        }
        return out
      })(),
    ])
    const liveBy = {}
    for (const r of matCounts) if (r._id) liveBy[String(r._id).toLowerCase()] = r.n

    return NextResponse.json({
      tier: scope.tier,
      tierLabel: TIER_LABEL[scope.tier],
      scopeLabel: scope.label,
      canAddCourse: scope.tier === 'dept' || scope.tier === 'faculty' || scope.tier === 'school',
      facultyKey,
      facultyDepartments,
      schoolProfile,
      manageable: manageableFor(scope.tier),
      slots: ORGANIZER_ORDER.map(t => ({ tier: t, slots: slots[t], holders: holders[t]?.size || 0, min: STANDARD_MIN_SLOTS[t] })),
      myPoints: points,
      courses,
      people: people.map(p => {
        const email = String(p.email || '').toLowerCase()
        const contributions = liveBy[email] || 0
        const reviews = revCounts[email] || 0
        const pts = contributions * POINTS_PER_MATERIAL + reviews * POINTS_PER_REVIEW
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
    const points = await pointsOf(user.email)
    const slotsNow = await getTierSlots()
    const { holders } = await computeTierHolders(slotsNow)
    const scope = organizerScope(user, points, tierOfUser(user, points, holders))
    if (!scope) return NextResponse.json({ error: 'Organizers only' }, { status: 403 })
    const me = String(user.email).toLowerCase()
    const now = new Date().toISOString()
    const body = await request.json().catch(() => ({}))
    const { action } = body || {}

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

    // School identity: name + image, managed by the School organizer only.
    if (action === 'set-school-profile') {
      if (scope.tier !== 'school') return NextResponse.json({ error: 'Only the School organizer manages the school identity' }, { status: 403 })
      const name = String(body.name || '').trim().slice(0, 120)
      const imageUrl = String(body.imageUrl || '').trim().slice(0, 1000)
      if (imageUrl && !/^https?:\/\//.test(imageUrl)) return NextResponse.json({ error: 'Image link must start with http(s)://' }, { status: 400 })
      if (!name && !imageUrl) return NextResponse.json({ error: 'Give the school a name or an image' }, { status: 400 })
      const col = await getCollection('apex_config')
      await col.updateOne({ _id: 'school_profile' }, { $set: { name, imageUrl, updatedBy: me, updatedAt: now } }, { upsert: true })
      return NextResponse.json({ success: true })
    }

    const coursesCol = await getCollection('courses')
    const curriculumCol = await getCollection('curriculum_courses')
    const topicsCol = await getCollection('curriculum_topics')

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
      const dupe = await topicsCol.findOne({ courseCode: code, title })
      if (dupe) return NextResponse.json({ error: 'That topic already exists' }, { status: 409 })
      const max = await topicsCol.find({ courseCode: code }).sort({ order: -1 }).limit(1).toArray().catch(() => [])
      const order = max.length && Number.isFinite(max[0].order) ? max[0].order + 1 : 1
      await topicsCol.insertOne({ courseCode: code, id: `organizer-${Date.now().toString(36)}`, title, order, origin: 'organizer', authorEmail: me, createdAt: now })
      return NextResponse.json({ success: true })
    }

    if (action === 'rename-topic' || action === 'remove-topic') {
      let oid
      try { oid = new ObjectId(String(body.topicId || '')) } catch { return NextResponse.json({ error: 'Invalid topic id' }, { status: 400 }) }
      const doc = await topicsCol.findOne({ _id: oid })
      if (!doc) return NextResponse.json({ error: 'Topic not found' }, { status: 404 })
      if (!courseInScope(normCourse(doc.courseCode), scope)) return NextResponse.json({ error: 'Outside your scope' }, { status: 403 })
      if (action === 'remove-topic') {
        await topicsCol.deleteOne({ _id: oid })
        return NextResponse.json({ success: true })
      }
      const title = String(body.title || '').trim().slice(0, 200)
      if (title.length < 3) return NextResponse.json({ error: 'Give the topic a title' }, { status: 400 })
      await topicsCol.updateOne({ _id: oid }, { $set: { title } })
      return NextResponse.json({ success: true })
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
