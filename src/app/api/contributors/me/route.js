import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { POINTS_PER_MATERIAL } from '@/lib/contributor-tasks'

export const dynamic = 'force-dynamic'

const CONTRIBUTOR_ROLES = ['editor', 'official', 'admin']
const PUBLIC_MATCH = { isPublic: { $ne: false }, status: { $nin: ['pending', 'rejected', 'revoked'] } }

// GET — the signed-in user's contributor state: applied?, points,
// contributions, recent uploads and task claims.
export async function GET(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const email = String(user.email).toLowerCase()

    let applied = !!user.admin || CONTRIBUTOR_ROLES.includes(user.role)
    if (!applied) {
      const reqs = await getCollection('contributor_requests')
      applied = !!(await reqs.findOne({ email, status: 'approved' }))
    }

    const mats = await getCollection('user_materials')
    const mine = { $or: [{ ownerEmail: email }, { uploaderEmail: email }] }
    const [contributionsCount, publicCount, recentDocs, claimDocs] = await Promise.all([
      mats.countDocuments(mine).catch(() => 0),
      mats.countDocuments({ ...mine, ...PUBLIC_MATCH }).catch(() => 0),
      mats.find(mine).sort({ createdAt: -1 }).limit(8)
        .project({ title: 1, fileName: 1, itemKind: 1, courseCode: 1, createdAt: 1, isPublic: 1, url: 1 })
        .toArray().catch(() => []),
      getCollection('contributor_claims').then(cc => cc.find({ userEmail: email }).toArray()).catch(() => []),
    ])

    const claims = {}
    for (const cl of claimDocs) claims[cl.taskKey] = cl.status

    return NextResponse.json({
      applied,
      isContributor: applied,
      role: user.role || 'student',
      admin: !!user.admin,
      name: user.name || '',
      email,
      points: publicCount * POINTS_PER_MATERIAL,
      contributionsCount,
      recent: recentDocs.map(m => ({
        id: String(m._id),
        title: m.title || m.fileName || 'Untitled',
        itemKind: m.itemKind || 'file',
        courseCode: m.courseCode || null,
        createdAt: m.createdAt || null,
        isPublic: m.isPublic !== false,
        url: m.url || null,
      })),
      claims,
    })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load your contributor state' }, { status: 500 })
  }
}
