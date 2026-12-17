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

    const col = await getCollection('user_materials')
    const doc = await col.findOne({ _id: id })
    if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const owners = [doc.ownerEmail, doc.uploaderEmail, doc.addedBy, ...(doc.uploaders || [])]
      .map(v => String(v || '').toLowerCase()).filter(Boolean)
    if (!user.admin && !owners.includes(me)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const versions = (Array.isArray(doc.versions) ? doc.versions : [])
      .map(v => ({
        v: Number(v?.v) || 1,
        at: v?.at || null,
        by: String(v?.by || '').toLowerCase() === me ? 'you' : (v?.by || ''),
        note: String(v?.note || ''),
      }))
      .filter(v => v.at || v.note)

    return NextResponse.json({
      viewerEmail: me,
      item: {
        id: String(doc._id),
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
        references: (Array.isArray(doc.references) ? doc.references : [])
          .map(r => (typeof r === 'string' ? { label: r, url: r } : { label: String(r?.label || r?.url || ''), url: String(r?.url || '') }))
          .filter(r => r.url),
        versions,
        createdAt: doc.createdAt || null,
        updatedAt: doc.updatedAt || null,
      },
    })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load this contribution' }, { status: 500 })
  }
}
