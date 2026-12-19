import { NextResponse } from 'next/server'
import { getDB } from '@/lib/db'
import { ObjectId } from 'mongodb'
import { userUniversityOf } from '@/lib/curriculum'
import { requireWriter, revision } from '../../_lib'

// PATCH — edit an activity, university-scoped:
// - core activity: admins edit directly; officials get a pending fork
//   (copyOf=<core id>) that replaces the core entry for their
//   university once a same-university reviewer approves it.
// - own pending activity: edited in place (stays pending).
// - own approved activity: officials propose a pending fork
//   (forksDocId=<id>); approval applies it to the live doc. Admins
//   edit directly.
const EDITABLE = ['title', 'kind', 'payload', 'order', 'status']

export async function PATCH(request, { params }) {
  try {
    const { id } = await params
    if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const db = await getDB()
    const col = db.collection('topic_activities')
    const existing = await col.findOne({ _id: new ObjectId(id) })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const isCore = (existing.origin || 'core') === 'core'
    const gate = await requireWriter(request, isCore ? null : existing.origin)
    if (gate.error) return NextResponse.json({ error: gate.error }, { status: 403 })

    const body = await request.json()
    const update = {}
    for (const k of EDITABLE) {
      if (body[k] !== undefined) update[k] = body[k]
    }
    if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
    update.updatedAt = new Date().toISOString()

    const direct = gate.user.admin || existing.status === 'pending'
    if (direct) {
      await col.updateOne({ _id: existing._id }, { $set: update })
      await revision(db, { action: 'update', collection: 'topic_activities', docId: id, before: existing, after: { ...existing, ...update }, by: gate.user.email, university: existing.origin || null })
      return NextResponse.json({ success: true })
    }

    const uni = userUniversityOf(gate.user)
    if (!uni) return NextResponse.json({ error: 'Set your school in your profile first — activities are scoped to your university.' }, { status: 400 })
    if (!isCore && existing.origin !== uni) {
      return NextResponse.json({ error: 'That activity belongs to another university' }, { status: 403 })
    }

    const forkFilter = isCore
      ? { copyOf: String(existing._id), origin: uni, status: 'pending', deleted: { $ne: true } }
      : { forksDocId: String(existing._id), origin: uni, status: 'pending' }
    const pendingFork = await col.findOne(forkFilter)
    if (pendingFork) {
      await col.updateOne({ _id: pendingFork._id }, { $set: update })
      return NextResponse.json({ success: true, pending: true })
    }
    const fork = {
      courseCode: existing.courseCode, topicId: existing.topicId,
      kind: update.kind ?? existing.kind, title: update.title ?? existing.title,
      payload: update.payload ?? existing.payload ?? {}, order: update.order ?? existing.order ?? 9,
      copyOf: String(existing._id), forksDocId: isCore ? null : String(existing._id),
      origin: uni, status: 'pending',
      createdBy: gate.user.email, authorEmail: gate.user.email, updatedAt: update.updatedAt,
    }
    const result = await col.insertOne(fork)
    await revision(db, { action: 'create', collection: 'topic_activities', docId: result.insertedId, before: existing, after: fork, by: gate.user.email, university: uni })
    return NextResponse.json({ success: true, pending: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to update: ' + error.message }, { status: 500 })
  }
}

// DELETE — core activities can only be removed for your university via
// a pending tombstone (copyOf=<core id>, deleted:true); own approved
// activities likewise (forksDocId). Own pending items are cancelled
// outright; admins delete directly.
export async function DELETE(request, { params }) {
  try {
    const { id } = await params
    if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const db = await getDB()
    const col = db.collection('topic_activities')
    const existing = await col.findOne({ _id: new ObjectId(id) })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const isCore = (existing.origin || 'core') === 'core'
    const gate = await requireWriter(request, isCore ? null : existing.origin)
    if (gate.error) return NextResponse.json({ error: gate.error }, { status: 403 })

    if (gate.user.admin || existing.status === 'pending') {
      await col.deleteOne({ _id: existing._id })
      await revision(db, { action: 'delete', collection: 'topic_activities', docId: id, before: existing, after: null, by: gate.user.email, university: existing.origin || null })
      return NextResponse.json({ success: true })
    }

    const uni = userUniversityOf(gate.user)
    if (!uni) return NextResponse.json({ error: 'Set your school in your profile first — activities are scoped to your university.' }, { status: 400 })
    if (!isCore && existing.origin !== uni) {
      return NextResponse.json({ error: 'That activity belongs to another university' }, { status: 403 })
    }

    const tombstoneFilter = isCore
      ? { copyOf: String(existing._id), origin: uni, status: 'pending', deleted: true }
      : { forksDocId: String(existing._id), origin: uni, status: 'pending', deleted: true }
    if (await col.findOne(tombstoneFilter)) return NextResponse.json({ success: true, pending: true })

    const now = new Date().toISOString()
    const tombstone = {
      courseCode: existing.courseCode, topicId: existing.topicId, kind: existing.kind,
      title: existing.title, payload: existing.payload ?? {}, order: existing.order ?? 9,
      copyOf: String(existing._id), forksDocId: isCore ? null : String(existing._id),
      origin: uni, status: 'pending', deleted: true,
      createdBy: gate.user.email, authorEmail: gate.user.email, updatedAt: now,
    }
    const result = await col.insertOne(tombstone)
    await revision(db, { action: 'create', collection: 'topic_activities', docId: result.insertedId, before: existing, after: tombstone, by: gate.user.email, university: uni })
    return NextResponse.json({ success: true, pending: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to delete: ' + error.message }, { status: 500 })
  }
}
