import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { effectiveTopics, userUniversityOf } from '@/lib/curriculum'

function normCourse(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, ' ').replace(/^([A-Z]+)(\d+)$/, '$1 $2') || null
}

function canContribute(user) {
  return !!user && (!!user.admin || ['editor', 'official', 'admin'].includes(user.role))
}

// POST /api/contribute/topics — add a new topic shell to a course.
// Content gets attached afterwards via the Add flow.
export async function POST(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!canContribute(user)) return NextResponse.json({ error: 'Contributor only' }, { status: 403 })
    const body = await request.json()
    const courseCode = normCourse(body.courseCode)
    const title = String(body.title || '').trim().slice(0, 200)
    if (!courseCode) return NextResponse.json({ error: 'courseCode required' }, { status: 400 })
    if (title.length < 3) return NextResponse.json({ error: 'Give the topic a title' }, { status: 400 })
    const col = await getCollection('curriculum_topics')
    // A new topic shell is scoped like any other edit: with a school on
    // the profile it lands as a pending overlay for that university
    // (a same-university reviewer approves it); without one it stays a
    // universal topic, as before.
    const uni = userUniversityOf(user)
    const raw = await col.find({ courseCode }).sort({ order: 1 }).toArray().catch(() => [])
    const eff = effectiveTopics(raw, uni)
    const dupe = eff.find(t => String(t.title || '').trim().toLowerCase() === title.toLowerCase())
    if (dupe) return NextResponse.json({ error: 'That topic already exists', id: String(dupe._id) }, { status: 409 })
    const order = eff.reduce((m, t) => Math.max(m, Number.isFinite(t.order) ? t.order : 0), 0) + 1
    const id = uni ? `${uni}-${Date.now().toString(36)}` : `contrib-${Date.now().toString(36)}`
    const now = new Date().toISOString()
    const res = await col.insertOne({
      courseCode, id, title, order,
      origin: uni || 'contributor',
      university: uni,
      baseId: null,
      status: uni ? 'pending' : 'approved',
      authorEmail: String(user.email).toLowerCase(),
      createdAt: now,
      updatedAt: now,
    })
    return NextResponse.json({ success: true, id: res.insertedId.toString(), topicId: id, pending: !!uni }, { status: 201 })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
