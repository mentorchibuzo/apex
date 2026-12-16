import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { POINTS_PER_MATERIAL, ownerExpr } from '@/lib/contributor-tasks'

export const dynamic = 'force-dynamic'

// GET — top contributors by public materials uploaded (10 pts each).
export async function GET() {
  try {
    const mats = await getCollection('user_materials')
    const rows = await mats.aggregate([
      { $match: { isPublic: { $ne: false }, status: { $nin: ['pending', 'rejected', 'revoked'] } } },
      { $group: { _id: ownerExpr(), n: { $sum: 1 } } },
      { $match: { _id: { $ne: null } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]).toArray().catch(() => [])

    const emails = rows.map(r => String(r._id).toLowerCase())
    const users = emails.length
      ? await getCollection('users').then(cc => cc.find({ email: { $in: emails } }).project({ email: 1, name: 1, department: 1, level: 1, role: 1, admin: 1 }).toArray()).catch(() => [])
      : []
    const byEmail = {}
    for (const u of users) byEmail[String(u.email).toLowerCase()] = u

    const leaders = rows.map(r => {
      const email = String(r._id).toLowerCase()
      const u = byEmail[email] || {}
      return {
        email,
        name: u.name || '',
        department: u.department || '',
        level: u.level || '',
        count: r.n,
        points: r.n * POINTS_PER_MATERIAL,
      }
    })
    return NextResponse.json({ leaders })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load leaderboard' }, { status: 500 })
  }
}
