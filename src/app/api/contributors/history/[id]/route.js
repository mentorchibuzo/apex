import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'

export const dynamic = 'force-dynamic'

// GET /api/contributors/history/[id] — one of MY contributions with its
// review state and version timeline. Owner-only (404 for anyone else's).
export async function GET(request, { params }) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const me = String(user.email).toLowerCase()

    let id
    try { id = new ObjectId(String(params?.id || '')) } catch { return NextResponse.json({ error: 'Invalid id' }, { status: 400 }) }

    const kind = new URL(request.url).searchParams.get('kind') || ''

    const mapVersions = (doc) => (Array.isArray(doc.versions) ? doc.versions : [])
      .map(v => ({
        v: Number(v?.v) || 1,
        at: v?.at || null,
        by: String(v?.by || '').toLowerCase() === me ? 'you' : (v?.by || ''),
        note: String(v?.note || ''),
      }))
      .filter(v => v.at || v.note)

    const mapRefs = (doc) => (Array.isArray(doc.references) ? doc.references : [])
      .map(r => (typeof r === 'string' ? { label: r, url: r } : { label: String(r?.label || r?.url || ''), url: String(r?.url || '') }))
      .filter(r => r.url)

    // Past questions (bulk/single uploads) live in the questions collection.
    if (kind === 'question') {
      const qcol = await getCollection('questions')
      const q = await qcol.findOne({ _id: id })
      if (!q) return NextResponse.json({ error: 'Not found' }, { status: 404 })
      if (!user.admin && String(q.authorEmail || '').toLowerCase() !== me) return NextResponse.json({ error: 'Not found' }, { status: 404 })
      const status = q.status || null
      return NextResponse.json({
        viewerEmail: me,
        item: {
          id: String(q._id),
          src: 'question',
          title: String(q.question || 'Past question'),
          itemKind: 'question',
          questionType: q.questionType || 'sba',
          question: String(q.question || ''),
          options: q.options && typeof q.options === 'object' ? q.options : {},
          correctAnswer: q.correctAnswer ?? null,
          blankAnswers: Array.isArray(q.blankAnswers) ? q.blankAnswers : [],
          explanation: typeof q.explanation === 'string' ? q.explanation : null,
          imageUrl: typeof q.imageUrl === 'string' ? q.imageUrl : null,
          courseCode: q.courseCode || null,
          topic: typeof q.section === 'string' ? q.section : null,
          description: null,
          url: null,
          thumb: null,
          mime: null,
          size: null,
          status,
          isPublic: !['pending', 'rejected', 'revoked'].includes(status),
          changeNote: typeof q.changeNote === 'string' ? q.changeNote : null,
          reviewedBy: q.reviewedBy || null,
          reviewedAt: q.reviewedAt || null,
          reviewNote: typeof q.reviewNote === 'string' ? q.reviewNote : null,
          references: mapRefs(q),
          versions: mapVersions(q),
          createdAt: q.createdAt || null,
          updatedAt: q.updatedAt || null,
        },
      })
    }

    const col = await getCollection('user_materials')
    const doc = await col.findOne({ _id: id })
    if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const owners = [doc.ownerEmail, doc.uploaderEmail, doc.addedBy, ...(doc.uploaders || [])]
      .map(v => String(v || '').toLowerCase()).filter(Boolean)
    if (!user.admin && !owners.includes(me)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const versions = mapVersions(doc)

    return NextResponse.json({
      viewerEmail: me,
      item: {
        id: String(doc._id),
        src: 'material',
        title: doc.title || doc.fileName || 'Untitled',
        fileName: doc.fileName || null,
        itemKind: doc.itemKind || 'file',
        courseCode: doc.courseCode || null,
        topic: typeof doc.topic === 'string' ? doc.topic : null,
        description: typeof doc.description === 'string' ? doc.description : null,
        url: doc.url || null,
        thumb: doc.thumb || null,
        mime: doc.mime || null,
        size: Number.isFinite(Number(doc.size)) ? Number(doc.size) : null,
        status: doc.status || null,
        isPublic: doc.isPublic !== false,
        changeNote: typeof doc.changeNote === 'string' ? doc.changeNote : null,
        reviewedBy: doc.reviewedBy || null,
        reviewedAt: doc.reviewedAt || null,
        reviewNote: typeof doc.reviewNote === 'string' ? doc.reviewNote : null,
        references: mapRefs(doc),
        versions,
        createdAt: doc.createdAt || null,
        updatedAt: doc.updatedAt || null,
      },
    })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load this contribution' }, { status: 500 })
  }
}
