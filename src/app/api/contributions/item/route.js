import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { toItem } from '@/lib/review-item'

const COLLECTIONS = ['questions', 'readings', 'user_materials', 'videos']

// GET /api/contributions/item?collection=&id= — one contribution, for its
// owner's detail page (/profile/contributions/[collection]/[id]).
// Only the author/owner (or an admin reviewer) may read it.
export async function GET(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
    const { searchParams } = new URL(request.url)
    const collection = searchParams.get('collection')
    const id = searchParams.get('id')
    if (!COLLECTIONS.includes(collection)) return NextResponse.json({ error: 'Bad collection' }, { status: 400 })
    let oid
    try { oid = new ObjectId(String(id || '')) } catch { return NextResponse.json({ error: 'Bad id' }, { status: 400 }) }
    const col = await getCollection(collection).catch(() => null)
    const doc = col ? await col.findOne({ _id: oid }).catch(() => null) : null
    if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const me = String(user.email).toLowerCase()
    const owner = String(doc.authorEmail || doc.ownerEmail || doc.addedBy || '').toLowerCase()
    if (!user.admin && owner !== me) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    return NextResponse.json({ item: toItem(collection, doc) })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
