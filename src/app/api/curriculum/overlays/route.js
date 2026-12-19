import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getCollection, getDB } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { userUniversityOf } from '@/lib/curriculum'
import { notifyUser } from '@/lib/notify'
import { computeTierHolders, getTierSlots, earnedReviewerInfo } from '@/lib/contributor-tasks'
import { revision } from '../_lib'

export const dynamic = 'force-dynamic'

// University overlay review: organizers' pending topic/activity edits
// wait here until a reviewer of the SAME university (official/admin)
// approves them — only then do they go live, and only for that
// university. Admins (platform) can review any university's queue.
// Reviewers never review their own proposals (admins exempt).
function isReviewer(u) {
  return !!u && (!!u.admin || ['official', 'admin'].includes(u.role || ''))
}

// Appointed reviewers, plus contributors who earned it (100+ pts,
// ≥60% approval) — same rule as the main review queue.
async function canReview(user) {
  if (isReviewer(user)) return true
  try {
    const { pointsBy, decidedBy } = await computeTierHolders(await getTierSlots())
    return earnedReviewerInfo(user.email, pointsBy, decidedBy).earned
  } catch { return false }
}

async function gate(request) {
  const user = await getUserFromToken(request)
  if (!user) return { error: 'Unauthorized', status: 401 }
  if (!(await canReview(user))) return { error: 'Reviewers only', status: 403 }
  return { user, uni: userUniversityOf(user), me: String(user.email || '').toLowerCase() }
}

function collectionOf(body) {
  return body?.collection === 'activities' ? 'topic_activities' : 'curriculum_topics'
}

function uniOfDoc(collection, doc) {
  return collection === 'topic_activities' ? (doc.origin || null) : (doc.university || null)
}

function authorOf(collection, doc) {
  return String(doc.authorEmail || doc.createdBy || '').toLowerCase()
}

export async function GET(request) {
  try {
    const g = await gate(request)
    if (g.error) return NextResponse.json({ error: g.error }, { status: g.status })
    const { user, uni, me } = g
    if (!user.admin && !uni) return NextResponse.json({ pending: [], university: null })

    const [topicsCol, actsCol] = await Promise.all([
      getCollection('curriculum_topics'),
      getCollection('topic_activities').catch(() => null),
    ])
    const topicFilter = { status: 'pending', ...(user.admin ? {} : { university: uni }) }
    const topics = await topicsCol.find(topicFilter).sort({ createdAt: 1 }).limit(100).toArray().catch(() => [])
    const acts = actsCol
      ? await actsCol.find({ status: 'pending', origin: { $exists: true, $ne: 'core' }, ...(user.admin ? {} : { origin: uni }) }).sort({ createdAt: 1 }).limit(100).toArray().catch(() => [])
      : []

    const visible = (d, coll) => user.admin || authorOf(coll, d) !== me
    let items = [
      ...topics.filter(d => visible(d, 'curriculum_topics')).map(d => ({
        collection: 'topics', id: String(d._id), courseCode: d.courseCode || null,
        title: d.title || '', deleted: !!d.deleted, baseId: d.baseId || null,
        university: d.university || null, author: authorOf('curriculum_topics', d),
        createdAt: d.createdAt || null,
        kindLabel: d.deleted ? 'Remove topic' : (d.baseId ? 'Rename topic' : 'New topic'),
      })),
      ...acts.filter(d => visible(d, 'topic_activities')).map(d => ({
        collection: 'activities', id: String(d._id), courseCode: d.courseCode || null,
        title: d.title || '', deleted: !!d.deleted, baseId: d.copyOf || null,
        university: d.origin || null, author: authorOf('topic_activities', d),
        createdAt: d.createdAt || null,
        kindLabel: d.deleted ? 'Remove activity' : (d.copyOf ? 'Edit activity' : 'New activity'),
      })),
    ]
    items.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    items = items.slice(0, 100)

    // What the student sees today for the base being changed, so the
    // reviewer judges "Alpha -> Alpha Renamed", not a bare title.
    const baseIds = [...new Set(items.filter(i => i.collection === 'topics' && i.baseId).map(i => i.baseId))]
    if (baseIds.length) {
      const bases = await topicsCol.find({ id: { $in: baseIds } }).project({ id: 1, title: 1 }).toArray().catch(() => [])
      const byId = {}
      for (const b of bases) byId[String(b.id)] = b.title || ''
      for (const it of items) if (it.baseId && byId[it.baseId]) it.baseTitle = byId[it.baseId]
    }
    return NextResponse.json({ pending: items, university: uni, isAdmin: !!user.admin })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

// Approve: apply the overlay (see header). Decline: reason required,
// proposal deleted, editor notified — the universal topic is untouched
// either way until approval.
export async function POST(request) {
  try {
    const g = await gate(request)
    if (g.error) return NextResponse.json({ error: g.error }, { status: g.status })
    const { user, uni, me } = g

    const body = await request.json().catch(() => ({}))
    const { action } = body || {}
    if (!['approve', 'decline'].includes(action)) return NextResponse.json({ error: 'Bad action' }, { status: 400 })
    let oid
    try { oid = new ObjectId(String(body.id || '')) } catch { return NextResponse.json({ error: 'Invalid id' }, { status: 400 }) }

    const collection = collectionOf(body)
    const db = await getDB()
    const col = db.collection(collection)
    const doc = await col.findOne({ _id: oid })
    if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (doc.status !== 'pending') return NextResponse.json({ error: 'This edit has already been reviewed' }, { status: 409 })

    const docUni = uniOfDoc(collection, doc)
    if (!user.admin) {
      if (!uni || docUni !== uni) return NextResponse.json({ error: 'This edit belongs to another university' }, { status: 403 })
      if (authorOf(collection, doc) === me) return NextResponse.json({ error: 'You cannot review your own edit' }, { status: 403 })
    }
    const author = authorOf(collection, doc)
    const now = new Date().toISOString()

    if (action === 'decline') {
      const reason = String(body.reason || '').trim()
      if (reason.length < 3) return NextResponse.json({ error: 'A decline reason is required — tell the organizer what to fix' }, { status: 400 })
      await col.deleteOne({ _id: oid })
      await revision(db, {
        action: 'delete', collection, docId: String(oid), before: doc,
        after: { declined: true, reason: reason.slice(0, 500), reviewedBy: me, reviewedAt: now },
        by: me, university: docUni,
      })
      if (author && author !== me) {
        notifyUser(author, { type: 'contribute', title: 'Topic edit not approved', message: `${String(doc.title || 'Topic edit').slice(0, 80)} · ${reason.slice(0, 200)}`, link: '/contributors' }).catch(() => {})
      }
      return NextResponse.json({ success: true, action })
    }

    // --- approve ---
    if (collection === 'curriculum_topics') {
      await approveTopic(db, col, doc, docUni, me, now)
    } else {
      await approveActivity(db, col, doc, docUni, me, now)
    }
    if (author && author !== me) {
      notifyUser(author, { type: 'contribute', title: 'Topic edit approved ✓ — now live for your university', message: `${String(doc.title || 'Topic edit').slice(0, 80)} · visible to ${docUni} students`, link: '/contributors' }).catch(() => {})
    }
    return NextResponse.json({ success: true, action })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

async function approveTopic(db, col, doc, uni, me, now) {
  const baseId = doc.baseId || null
  if (doc.deleted) {
    if (doc.forksDocId && ObjectId.isValid(doc.forksDocId)) {
      // Removing a university-added topic: delete it and all its overlays.
      await col.deleteOne({ _id: new ObjectId(doc.forksDocId) }).catch(() => {})
      await col.deleteMany({ university: uni, baseId })
    } else {
      // Removing a universal topic for this university: supersede any
      // live rename fork, keep the tombstone as the live marker.
      await col.deleteMany({ university: uni, baseId, _id: { $ne: doc._id }, deleted: { $ne: true } }).catch(() => {})
      await col.updateOne({ _id: doc._id }, { $set: { status: 'approved', reviewedBy: me, reviewedAt: now, updatedAt: now } })
    }
  } else if (doc.forksDocId && ObjectId.isValid(doc.forksDocId)) {
    // Rename of a university-added topic: apply to the live doc, drop fork.
    const patch = { title: doc.title, updatedAt: now }
    if (Number.isFinite(doc.order)) patch.order = doc.order
    await col.updateOne({ _id: new ObjectId(doc.forksDocId) }, { $set: patch }).catch(() => {})
    await col.deleteOne({ _id: doc._id })
  } else if (baseId) {
    // Rename fork of a universal topic: becomes this university's live
    // version; any previous live fork/tombstone for the base is replaced.
    await col.deleteMany({ university: uni, baseId, _id: { $ne: doc._id }, status: 'approved' }).catch(() => {})
    await col.updateOne({ _id: doc._id }, { $set: { status: 'approved', id: `${baseId}__${uni}`, reviewedBy: me, reviewedAt: now, updatedAt: now } })
  } else {
    await col.updateOne({ _id: doc._id }, { $set: { status: 'approved', reviewedBy: me, reviewedAt: now, updatedAt: now } })
  }
  await revision(db, { action: 'update', collection: 'curriculum_topics', docId: String(doc._id), before: doc, after: { ...doc, status: 'approved' }, by: me, university: uni })
}

async function approveActivity(db, col, doc, uni, me, now) {
  if (doc.deleted) {
    if (doc.forksDocId && ObjectId.isValid(doc.forksDocId)) {
      await col.deleteOne({ _id: new ObjectId(doc.forksDocId) }).catch(() => {})
      await col.deleteOne({ _id: doc._id })
    } else {
      await col.updateOne({ _id: doc._id }, { $set: { status: 'approved', reviewedBy: me, reviewedAt: now, updatedAt: now } })
    }
  } else if (doc.forksDocId && ObjectId.isValid(doc.forksDocId)) {
    const { title, kind, payload, order } = doc
    await col.updateOne({ _id: new ObjectId(doc.forksDocId) }, { $set: { title, kind, payload, order, updatedAt: now } }).catch(() => {})
    await col.deleteOne({ _id: doc._id })
  } else if (doc.copyOf) {
    await col.deleteMany({ origin: uni, copyOf: doc.copyOf, _id: { $ne: doc._id }, status: 'approved', deleted: { $ne: true } }).catch(() => {})
    await col.updateOne({ _id: doc._id }, { $set: { status: 'approved', reviewedBy: me, reviewedAt: now, updatedAt: now } })
  } else {
    await col.updateOne({ _id: doc._id }, { $set: { status: 'approved', reviewedBy: me, reviewedAt: now, updatedAt: now } })
  }
  await revision(db, { action: 'update', collection: 'topic_activities', docId: String(doc._id), before: doc, after: { ...doc, status: 'approved' }, by: me, university: uni })
}
