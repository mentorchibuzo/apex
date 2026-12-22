import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { notifyUser } from '@/lib/notify'
import { POINTS_PER_REVIEW, computeTierHolders, getTierSlots, earnedReviewerInfo } from '@/lib/contributor-tasks'
import { resolveUserAvatar } from '@/lib/dice-avatar'

export const dynamic = 'force-dynamic'

// Reviewer queue: officials/admins (a tier above contributors) review
// pushed content — approve, decline (reason required) or edit then
// approve. Completed verdicts earn the reviewer POINTS_PER_REVIEW;
// contributors earn their material points once approved/live. Reviewers
// never review their own submissions (admins exempt).
const COLLECTIONS = ['questions', 'readings', 'user_materials']

const SNAP_FIELDS = {
  questions: ['question', 'questionType', 'options', 'correctAnswer', 'blankAnswers', 'explanation', 'section'],
  readings: ['title', 'content', 'coverUrl', 'pdfUrl', 'source'],
  user_materials: ['title', 'fileName', 'url', 'itemKind', 'description', 'mime', 'size', 'courseCode', 'topic', 'isPublic'],
}

function isReviewer(u) {
  return !!u && (!!u.admin || ['official', 'admin'].includes(u.role || ''))
}

// Role-appointed reviewers, plus contributors who EARNED it
// (100+ lifetime pts, ≥60% approval over ≥5 decided submissions).
async function canReview(user) {
  if (isReviewer(user)) return true
  try {
    const { pointsBy, decidedBy } = await computeTierHolders(await getTierSlots())
    return earnedReviewerInfo(user.email, pointsBy, decidedBy).earned
  } catch { return false }
}

function authorOf(d) {
  return String(d?.authorEmail || d?.ownerEmail || d?.addedBy || d?.uploaderEmail || '').toLowerCase()
}

function titleOf(d) {
  return String(d?.title || d?.fileName || d?.question || 'Untitled')
}

function snapshotOf(collection, d) {
  const snap = { status: d.status || 'approved' }
  for (const k of SNAP_FIELDS[collection] || []) {
    if (d[k] !== undefined) {
      try {
        const v = JSON.parse(JSON.stringify(d[k]))
        snap[k] = typeof v === 'string' && v.length > 50000 ? v.slice(0, 50000) : v
      } catch { snap[k] = null }
    }
  }
  return snap
}

async function pushVersion(col, collection, doc, { by, note }) {
  const versions = Array.isArray(doc.versions) ? doc.versions : []
  const entry = { v: versions.length + 1, at: new Date().toISOString(), by, note, snapshot: snapshotOf(collection, doc) }
  await col.updateOne({ _id: doc._id }, { $set: { versions: [...versions, entry], updatedAt: entry.at } })
}

function isPdfDoc(d) {
  return Boolean(d?.pdfUrl) || /\.pdf(\?|#|$)/i.test(String(d?.url || '')) || /\.pdf$/i.test(String(d?.fileName || ''))
}

function toItem(collection, d) {
  const base = {
    collection,
    id: String(d._id),
    title: titleOf(d),
    kind: collection === 'questions' ? (d.questionType || 'sba')
      : collection === 'readings'
        ? (isPdfDoc(d) ? 'pdf' : d.source === 'book' ? 'book' : 'notes')
        : (d.itemKind || 'file'),
    courseCode: d.courseCode || null,
    topic: d.topic || d.section || null,
    author: authorOf(d) || null,
    createdAt: d.createdAt || null,
    status: d.status || 'approved',
    reviewedBy: d.reviewedBy || null,
    reviewedAt: d.reviewedAt || null,
    reviewNote: d.reviewNote || null,
    changeNote: d.changeNote || null,
  }
  if (collection === 'questions') {
    base.preview = {
      question: d.question || '', questionType: d.questionType || 'sba',
      options: d.options || {}, correctAnswer: d.correctAnswer ?? null,
      blankAnswers: Array.isArray(d.blankAnswers) ? d.blankAnswers : [],
      explanation: d.explanation || '', section: d.section || null,
    }
  } else if (collection === 'readings') {
    // pdfUrl must reach the reviewer — a PDF reading's content is empty,
    // so without it the review screen can only show "(empty note)".
    base.preview = {
      title: d.title || '', content: d.content || '', coverUrl: d.coverUrl || d.cover || '',
      pdfUrl: isPdfDoc(d) ? (d.pdfUrl || d.url || null) : null,
    }
  } else {
    base.preview = {
      title: d.title || d.fileName || '', fileName: d.fileName || null,
      url: d.url || null, thumb: d.thumb || null, mime: d.mime || null,
      size: Number.isFinite(Number(d.size)) ? Number(d.size) : null,
      itemKind: d.itemKind || null, description: d.description || '', topic: d.topic || null,
    }
  }
  return base
}

function normCourse(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, ' ').replace(/^([A-Z]+)(\d+)$/, '$1 $2').slice(0, 32) || null
}

// Whitelist + validate an edit patch for the collection. Returns
// { patch } or { error }.
function buildPatch(collection, rawPatch, doc) {
  const p = rawPatch && typeof rawPatch === 'object' ? rawPatch : {}
  const out = {}
  if (collection === 'questions') {
    if (p.question !== undefined) {
      const q = String(p.question || '').trim()
      if (q.length < 10) return { error: 'Question is too short' }
      out.question = q.slice(0, 3000)
    }
    if (p.explanation !== undefined) out.explanation = String(p.explanation || '').trim().slice(0, 2000) || null
    if (p.options !== undefined) {
      const opts = {}
      for (const [k, v] of Object.entries(p.options || {})) {
        const key = String(k).toUpperCase().slice(0, 1)
        const val = String(v || '').trim().slice(0, 300)
        if (/^[A-E]$/.test(key) && val) opts[key] = val
      }
      if (Object.keys(opts).length < 2) return { error: 'An MCQ needs at least two options' }
      out.options = opts
    }
    if (p.correctAnswer !== undefined) {
      const ca = String(p.correctAnswer || '').toUpperCase().slice(0, 1)
      const opts = out.options || doc.options || {}
      if (!/^[A-E]$/.test(ca) || !opts[ca]) return { error: 'Pick a correct option that exists' }
      out.correctAnswer = ca
    }
    if (p.blankAnswers !== undefined) {
      const blanks = (Array.isArray(p.blankAnswers) ? p.blankAnswers : [p.blankAnswers])
        .map(s => String(s || '').trim().slice(0, 200)).filter(Boolean).slice(0, 6)
      if (!blanks.length) return { error: 'A fill-in-the-blank needs an accepted answer' }
      out.blankAnswers = blanks
      out.correctAnswer = blanks[0]
    }
  } else if (collection === 'readings') {
    if (p.title !== undefined) {
      const t = String(p.title || '').trim()
      if (t.length < 3) return { error: 'Give the note a title' }
      out.title = t.slice(0, 200)
    }
    if (p.content !== undefined) {
      const c = String(p.content || '')
      if (!c.replace(/<[^>]+>/g, '').trim()) {
        // PDF readings legitimately have no text content — an edit that
        // only touches title/cover must not fail with "The note is empty".
        if (!isPdfDoc(doc)) return { error: 'The note is empty' }
      } else {
        out.content = c.slice(0, 60000)
      }
    }
    if (p.coverUrl !== undefined) {
      const u = String(p.coverUrl || '').trim().slice(0, 1000)
      if (u && !/^https?:\/\//.test(u) && !u.startsWith('/')) return { error: 'Cover link must start with http(s):// or /' }
      out.coverUrl = u || null
    }
  } else {
    if (p.title !== undefined) {
      const t = String(p.title || '').trim()
      if (t.length < 3) return { error: 'Give it a title' }
      out.title = t.slice(0, 200)
    }
    if (p.description !== undefined) out.description = String(p.description || '').trim().slice(0, 500) || null
    if (p.topic !== undefined) out.topic = String(p.topic || '').trim().slice(0, 200) || null
    if (p.url !== undefined) {
      const u = String(p.url || '').trim()
      if (!/^https?:\/\//.test(u)) return { error: 'The link must start with http(s)://' }
      out.url = u.slice(0, 1000)
    }
    if (p.courseCode !== undefined) out.courseCode = normCourse(p.courseCode)
  }
  return { patch: out }
}

export async function GET(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!(await canReview(user))) return NextResponse.json({ error: 'Reviewers only' }, { status: 403 })
    const me = String(user.email).toLowerCase()

    const cols = {}
    for (const name of COLLECTIONS) cols[name] = await getCollection(name).catch(() => null)

    const pendingAll = []
    const recentAll = []
    let myReviews = 0
    for (const name of COLLECTIONS) {
      const col = cols[name]
      if (!col) continue
      const [pend, rec, mine] = await Promise.all([
        col.find({ status: 'pending' }).sort({ createdAt: 1 }).limit(100).toArray().catch(() => []),
        col.find({ reviewedBy: me }).sort({ reviewedAt: -1 }).limit(30).toArray().catch(() => []),
        col.countDocuments({ reviewedBy: me, status: { $ne: 'pending' } }).catch(() => 0),
      ])
      myReviews += mine
      for (const d of pend) {
        if (!user.admin && authorOf(d) === me) continue
        pendingAll.push(toItem(name, d))
      }
      for (const d of rec) recentAll.push(toItem(name, d))
    }
    pendingAll.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    recentAll.sort((a, b) => String(b.reviewedAt || b.createdAt || '').localeCompare(String(a.reviewedAt || a.createdAt || '')))

    // Attach the contributor's name + avatar to every item — a queue row
    // should read as a person (avatar + name), not a bare email string.
    const authorEmails = [...new Set([...pendingAll, ...recentAll].map(i => i.author).filter(Boolean))]
    const people = {}
    if (authorEmails.length) {
      const uCol = await getCollection('users').catch(() => null)
      // Case-insensitive email match — stored user emails may not be lowercased.
      const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const or = authorEmails.map(e => ({ email: new RegExp(`^${esc(e)}$`, 'i') }))
      const docs = uCol ? await uCol.find({ $or: or }).project({ email: 1, name: 1, avatar: 1, avatarConfig: 1 }).toArray().catch(() => []) : []
      for (const u of docs) {
        const key = String(u.email || '').toLowerCase()
        const resolved = resolveUserAvatar(u)
        people[key] = {
          authorName: u.name || null,
          authorAvatar: resolved.kind !== 'none' ? resolved.url : null,
        }
      }
    }
    for (const it of [...pendingAll, ...recentAll]) {
      const p = it.author ? people[String(it.author).toLowerCase()] : null
      it.authorName = p?.authorName || null
      it.authorAvatar = p?.authorAvatar || null
    }

    return NextResponse.json({
      pending: pendingAll.slice(0, 50),
      recent: recentAll.slice(0, 30),
      counts: { pending: pendingAll.length, myReviews },
      pointsPerReview: POINTS_PER_REVIEW,
      myPoints: myReviews * POINTS_PER_REVIEW,
      isReviewer: true,
    })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!(await canReview(user))) return NextResponse.json({ error: 'Reviewers only' }, { status: 403 })
    const me = String(user.email).toLowerCase()

    const body = await request.json().catch(() => ({}))
    const { collection, id, action } = body || {}
    if (!COLLECTIONS.includes(collection)) return NextResponse.json({ error: 'Bad collection' }, { status: 400 })
    if (!['approve', 'reject', 'edit'].includes(action)) return NextResponse.json({ error: 'Bad action' }, { status: 400 })

    let oid
    try { oid = new ObjectId(String(id || '')) } catch { return NextResponse.json({ error: 'Invalid id' }, { status: 400 }) }

    const col = await getCollection(collection)
    const doc = await col.findOne({ _id: oid })
    if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (!user.admin && authorOf(doc) === me) return NextResponse.json({ error: 'You cannot review your own submission' }, { status: 403 })
    if ((doc.status || 'approved') !== 'pending') return NextResponse.json({ error: 'This item has already been reviewed' }, { status: 409 })

    const now = new Date().toISOString()
    const title = titleOf(doc).slice(0, 120)

    if (action === 'reject') {
      const reason = String(body.reason || '').trim()
      if (reason.length < 3) return NextResponse.json({ error: 'A decline reason is required — tell the contributor what to fix' }, { status: 400 })
      const note = reason.slice(0, 500)
      await pushVersion(col, collection, doc, { by: me, note: `Rejected: ${note}` })
      await col.updateOne({ _id: oid }, { $set: { status: 'rejected', isPublic: false, reviewedBy: me, reviewedAt: now, reviewNote: note, updatedAt: now } })
      notifyUser(authorOf(doc), { type: 'contribute', title: 'Not approved', message: `${title} · ${note}`, link: '/contributors' }).catch(() => {})
      return NextResponse.json({ success: true, action, pointsEarned: POINTS_PER_REVIEW })
    }

    const { patch, error } = buildPatch(collection, body.patch, doc)
    if (error) return NextResponse.json({ error }, { status: 400 })
    const changed = Object.keys(patch).length > 0

    if (action === 'edit') {
      if (!changed) return NextResponse.json({ error: 'No editable changes' }, { status: 400 })
      await pushVersion(col, collection, doc, { by: me, note: 'Edited by reviewer' })
      await col.updateOne({ _id: oid }, { $set: { ...patch, updatedAt: now } })
      notifyUser(authorOf(doc), { type: 'contribute', title: 'Your submission was edited', message: `${title} · a reviewer improved it — still in review`, link: '/contributors' }).catch(() => {})
      return NextResponse.json({ success: true, action, pointsEarned: 0 })
    }

    // approve (applying any edits the reviewer made in the same step)
    await pushVersion(col, collection, doc, { by: me, note: changed ? 'Edited & approved' : 'Approved' })
    await col.updateOne({ _id: oid }, { $set: { ...patch, status: 'approved', isPublic: true, reviewedBy: me, reviewedAt: now, reviewNote: null, updatedAt: now } })
    notifyUser(authorOf(doc), { type: 'contribute', title: 'Approved ✓ — now live', message: `${title} · visible to everyone`, link: '/contributors' }).catch(() => {})
    return NextResponse.json({ success: true, action, pointsEarned: POINTS_PER_REVIEW })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
