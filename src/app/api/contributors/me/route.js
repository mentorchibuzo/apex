import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { POINTS_PER_MATERIAL, programmeCodeOf } from '@/lib/contributor-tasks'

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
    const [contributionsCount, publicCount, recentDocs, claimDocs, activityDocs] = await Promise.all([
      mats.countDocuments(mine).catch(() => 0),
      mats.countDocuments({ ...mine, ...PUBLIC_MATCH }).catch(() => 0),
      mats.find(mine).sort({ createdAt: -1 }).limit(8)
        .project({ title: 1, fileName: 1, itemKind: 1, courseCode: 1, createdAt: 1, isPublic: 1, url: 1, status: 1, reviewedAt: 1, topic: 1, thumb: 1 })
        .toArray().catch(() => []),
      getCollection('contributor_claims').then(cc => cc.find({ userEmail: email }).toArray()).catch(() => []),
      mats.find(mine).project({ createdAt: 1 }).toArray().catch(() => []),
    ])

    // Contribution activity (GitHub-style): uploads per day, last 364 days.
    // createdAt is an ISO string on API uploads but a Date on seeded docs —
    // bucket in JS so both count.
    const dayCounts = {}
    const cutoff = Date.now() - 364 * 86400000
    for (const d of activityDocs) {
      const t = new Date(d.createdAt).getTime()
      if (!Number.isFinite(t) || t < cutoff) continue
      const key = new Date(t).toISOString().slice(0, 10)
      dayCounts[key] = (dayCounts[key] || 0) + 1
    }
    const activity = Object.entries(dayCounts).map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date))

    const claims = {}
    for (const cl of claimDocs) claims[cl.taskKey] = cl.status

    return NextResponse.json({
      applied,
      isContributor: applied,
      role: user.role || 'student',
      admin: !!user.admin,
      name: user.name || '',
      email,
      department: user.department || '',
      level: user.level || '',
      programmeCode: programmeCodeOf(user.department),
      points: publicCount * POINTS_PER_MATERIAL,
      contributionsCount,
      recent: recentDocs.map(m => ({
        id: String(m._id),
        title: m.title || m.fileName || 'Untitled',
        itemKind: m.itemKind || 'file',
        courseCode: m.courseCode || null,
        topic: m.topic || null,
        thumb: m.thumb || null,
        createdAt: m.createdAt || null,
        // Review state: 'pending' | 'approved' | 'rejected' | 'revoked'
        // (older docs may have none → treated as approved when public).
        status: m.status || null,
        reviewedAt: m.reviewedAt || null,
        isPublic: m.isPublic !== false,
        url: m.url || null,
      })),
      claims,
      activity,
    })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load your contributor state' }, { status: 500 })
  }
}
