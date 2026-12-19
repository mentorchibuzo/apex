import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { POINTS_PER_MATERIAL, POINTS_PER_REVIEW, POINTS_PER_FLASHCARD, ownerExpr } from '@/lib/contributor-tasks'

export const dynamic = 'force-dynamic'

// GET — top contributors by points: live public materials (10 pts each)
// plus completed reviews (5 pts each), same math as /api/contributors/me.
export async function GET() {
  try {
    const mats = await getCollection('user_materials')
    const rows = await mats.aggregate([
      { $match: { isPublic: { $ne: false }, status: { $nin: ['pending', 'rejected', 'revoked'] } } },
      { $group: { _id: ownerExpr(), n: { $sum: 1 } } },
      { $match: { _id: { $ne: null } } },
    ]).toArray().catch(() => [])

    // Completed reviews per reviewer across all reviewed collections.
    const reviewAggs = await Promise.all(['questions', 'readings', 'user_materials'].map(async (name) => {
      const col = name === 'user_materials' ? mats : await getCollection(name).catch(() => null)
      if (!col) return []
      return col.aggregate([
        { $match: { reviewedBy: { $ne: null }, status: { $ne: 'pending' } } },
        { $group: { _id: '$reviewedBy', n: { $sum: 1 } } },
      ]).toArray().catch(() => [])
    }))
    const reviewRows = reviewAggs.flat()
    const reviewsBy = {}
    for (const r of reviewRows) {
      const email = String(r._id || '').toLowerCase()
      if (email) reviewsBy[email] = (reviewsBy[email] || 0) + r.n
    }

    // Approved notes + past questions count the same 10 pts as
    // materials (see /me) — otherwise those authors rank at zero.
    const extraRows = (await Promise.all(['readings', 'questions'].map(async (name) => {
      const col = await getCollection(name).catch(() => null)
      if (!col) return []
      return col.aggregate([
        { $match: { status: { $nin: ['pending', 'rejected', 'revoked'] } } },
        { $group: { _id: '$authorEmail', n: { $sum: 1 } } },
      ]).toArray().catch(() => [])
    }))).flat()

    // Authored flashcards: small creation credit (2 pts each, see /me).
    const cardRows = await getCollection('theory_references').then(cc => cc.aggregate([
      { $match: { status: { $nin: ['pending', 'rejected', 'revoked'] }, authorEmail: { $exists: true, $ne: null } } },
      { $group: { _id: '$authorEmail', n: { $sum: 1 } } },
    ]).toArray()).catch(() => [])

    const merged = new Map()
    for (const r of rows) {
      const email = String(r._id).toLowerCase()
      merged.set(email, { count: r.n, reviews: reviewsBy[email] || 0, cards: 0 })
    }
    for (const r of extraRows) {
      const email = String(r._id || '').toLowerCase()
      if (!email) continue
      const entry = merged.get(email)
      if (entry) entry.count += r.n
      else merged.set(email, { count: r.n, reviews: reviewsBy[email] || 0, cards: 0 })
    }
    for (const r of cardRows) {
      const email = String(r._id || '').toLowerCase()
      if (!email) continue
      const entry = merged.get(email)
      if (entry) entry.cards += r.n
      else merged.set(email, { count: 0, reviews: reviewsBy[email] || 0, cards: r.n })
    }
    for (const [email, n] of Object.entries(reviewsBy)) {
      if (!merged.has(email)) merged.set(email, { count: 0, reviews: n, cards: 0 })
    }
    const ranked = [...merged.entries()]
      .map(([email, v]) => ({ email, count: v.count, cards: v.cards || 0, reviews: v.reviews, points: v.count * POINTS_PER_MATERIAL + (v.cards || 0) * POINTS_PER_FLASHCARD + v.reviews * POINTS_PER_REVIEW }))
      .sort((a, b) => b.points - a.points)
      .slice(0, 10)

    const emails = ranked.map(r => r.email)
    const users = emails.length
      ? await getCollection('users').then(cc => cc.find({ email: { $in: emails } }).project({ email: 1, name: 1, department: 1, level: 1, role: 1, admin: 1 }).toArray()).catch(() => [])
      : []
    const byEmail = {}
    for (const u of users) byEmail[String(u.email).toLowerCase()] = u

    const leaders = ranked.map(r => {
      const email = r.email
      const u = byEmail[email] || {}
      return {
        email,
        name: u.name || '',
        department: u.department || '',
        level: u.level || '',
        count: r.count,
        reviews: r.reviews,
        points: r.points,
      }
    })
    return NextResponse.json({ leaders })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load leaderboard' }, { status: 500 })
  }
}
