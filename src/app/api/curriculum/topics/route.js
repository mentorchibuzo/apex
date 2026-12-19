import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { normalizeCourse, effectiveTopics, universityKeyOf, userUniversityOf } from '@/lib/curriculum'

// GET /api/curriculum/topics?course=COS+202&university=UNILAG
// Atomic topic list, ordered — universal topics with the viewer's
// university overlays applied (explicit ?university= wins, else the
// signed-in user's school, else universal only).
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const course = searchParams.get('course')
    if (!course) return NextResponse.json({ error: 'course required' }, { status: 400 })
    let uni = universityKeyOf(searchParams.get('university') || '')
    if (!uni) {
      const user = await getUserFromToken(request).catch(() => null)
      uni = userUniversityOf(user)
    }
    const col = await getCollection('curriculum_topics')
    const docs = await col.find({ courseCode: normalizeCourse(course) }).sort({ order: 1 }).toArray()
    const topics = effectiveTopics(docs, uni)
    return NextResponse.json(topics.map(d => ({ ...d, _id: d._id.toString() })))
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch topics' }, { status: 500 })
  }
}
