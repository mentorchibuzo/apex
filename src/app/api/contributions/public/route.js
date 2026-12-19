import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { streakFromDayKeys } from '@/lib/streak'
import { computeTierHolders, getTierSlots } from '@/lib/contributor-tasks'

function dayKey(d) {
  try {
    const t = new Date(d)
    if (isNaN(t)) return null
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  } catch { return null }
}

// GET /api/contributions/public?email= — safe public slice of a
// contributor's portfolio: APPROVED work only (no pending/rejected,
// no item list, no emails beyond the profile's own). Powers public
// profile stats + streak.
// Batch: ?emails=a,b,c (max 30) — per-email { approved, courses,
// streak, rank, medals } for ranking boards. Approved-only, no strangers'
// pending, no item lists.
function streakOf(byDay) {
  return streakFromDayKeys(byDay)
}

function medalsFor({ total, approved, courseCount, streak, bestDayCount }) {
  // Always return the full badge set with an explicit earned flag — the
  // profile UI renders earned badges in solid colour (green check) and
  // unearned ones greyed with a lock. Returning only earned badges
  // without the flag made every badge look locked.
  const medal = (cond, id, label, icon, desc) => ({ id, label, icon, desc, earned: !!cond })
  return [
    medal(total >= 1, 'first', 'First Contribution', '🌱', 'Submit your first item'),
    medal(approved >= 1, 'approved-1', 'Approved', '✅', 'Get one item approved'),
    medal(approved >= 10, 'ten', 'Ten Club', '🔟', '10 approved contributions'),
    medal(approved >= 25, 'scholar', 'Scholar', '🎓', '25 approved contributions'),
    medal(courseCount >= 3, 'polyglot', 'Multi-course', '🗺️', 'Contribute to 3+ courses'),
    medal(streak >= 7, 'streak-7', 'Week Streak', '🔥', 'Contribute 7 days in a row'),
    medal(streak >= 30, 'streak-30', 'Month Streak', '⚡', 'Contribute 30 days in a row'),
    medal(bestDayCount >= 5, 'prolific', 'Busiest Day', '🚀', '5+ items in one day'),
  ]
}
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const email = (searchParams.get('email') || '').toLowerCase().trim()
    const batch = (searchParams.get('emails') || '').split(',')
      .map(e => e.toLowerCase().trim()).filter(Boolean).slice(0, 30)
    if (!email && !batch.length) return NextResponse.json({ error: 'Email required' }, { status: 400 })

    // Own full portfolio (incl. pending) when the viewer asks for self.
    const viewer = await getUserFromToken(request).catch(() => null)
    const isSelf = viewer && String(viewer.email || '').toLowerCase() === email

    const [qCol, rCol, mCol, vCol] = await Promise.all([
      getCollection('questions').catch(() => null),
      getCollection('readings').catch(() => null),
      getCollection('user_materials').catch(() => null),
      getCollection('videos').catch(() => null),
    ])

    const approvedMatch = { status: { $nin: ['pending', 'rejected', 'revoked'] } }

    // ---- Batch board mode: aggregates per store (no doc cap) ----
    if (batch.length) {
      const per = new Map(batch.map(e => [e, { approved: 0, courses: new Set(), byDay: {} }]))
      const feedAgg = async (col, field) => {
        if (!col) return
        const rows = await col.aggregate([
          { $match: { [field]: { $in: batch }, ...approvedMatch } },
          {
            $group: {
              _id: {
                email: `$${field}`,
                day: { $substr: [{ $toString: '$createdAt' }, 0, 10] },
                course: { $ifNull: ['$courseCode', 'General'] },
              },
              n: { $sum: 1 },
            },
          },
        ]).toArray().catch(() => [])
        for (const r of rows) {
          const e = String(r._id?.email || '').toLowerCase()
          const slot = per.get(e)
          if (!slot) continue
          slot.approved += r.n
          if (r._id?.course) slot.courses.add(r._id.course)
          const k = r._id?.day
          if (k && /^\d{4}-\d{2}-\d{2}$/.test(k)) slot.byDay[k] = (slot.byDay[k] || 0) + r.n
        }
      }
      await Promise.all([
        feedAgg(qCol, 'authorEmail'),
        feedAgg(rCol, 'authorEmail'),
        feedAgg(mCol, 'ownerEmail'),
        feedAgg(vCol, 'ownerEmail'),
      ])

      // Rank ladder: shared contributor points (same definition as the
      // leaderboard + tiers, via computeTierHolders' cached pointsBy).
      let order = []
      try {
        const { pointsBy } = await computeTierHolders(await getTierSlots())
        order = Object.entries(pointsBy || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([e]) => e)
      } catch {}

      const users = {}
      for (const [e, s] of per) {
        const streak = streakOf(s.byDay)
        const bestDayCount = Object.values(s.byDay).reduce((a, b) => Math.max(a, b), 0)
        const courseCount = s.courses.size
        users[e] = {
          approved: s.approved,
          courses: courseCount,
          streak,
          rank: order.length ? (order.indexOf(e) >= 0 ? order.indexOf(e) + 1 : null) : null,
          medals: medalsFor({ total: s.approved, approved: s.approved, courseCount, streak, bestDayCount }),
        }
      }
      return NextResponse.json({ users })
    }

    // ---- Single profile mode: aggregates for math (no doc cap) ----
    const approvedOf = (col, field, email) =>
      col ? col.countDocuments({ [field]: email, ...approvedMatch }).catch(() => 0) : Promise.resolve(0)
    const [qTotal, rTotal, mTotal, vTotal, qAppr, rAppr, mAppr, vAppr] = await Promise.all([
      qCol ? qCol.countDocuments({ authorEmail: email }).catch(() => 0) : Promise.resolve(0),
      rCol ? rCol.countDocuments({ authorEmail: email }).catch(() => 0) : Promise.resolve(0),
      mCol ? mCol.countDocuments({ ownerEmail: email }).catch(() => 0) : Promise.resolve(0),
      vCol ? vCol.countDocuments({ ownerEmail: email }).catch(() => 0) : Promise.resolve(0),
      approvedOf(qCol, 'authorEmail', email),
      approvedOf(rCol, 'authorEmail', email),
      approvedOf(mCol, 'ownerEmail', email),
      approvedOf(vCol, 'ownerEmail', email),
    ])
    // Exact totals from counts (no doc cap); days + courses from aggregates.
    const approved = qAppr + rAppr + mAppr + vAppr
    let pending = 0
    if (isSelf) {
      const [qp, rp, mp, vp] = await Promise.all([
        qCol ? qCol.countDocuments({ authorEmail: email, status: 'pending' }).catch(() => 0) : Promise.resolve(0),
        rCol ? rCol.countDocuments({ authorEmail: email, status: 'pending' }).catch(() => 0) : Promise.resolve(0),
        mCol ? mCol.countDocuments({ ownerEmail: email, status: 'pending' }).catch(() => 0) : Promise.resolve(0),
        vCol ? vCol.countDocuments({ ownerEmail: email, status: 'pending' }).catch(() => 0) : Promise.resolve(0),
      ])
      pending = qp + rp + mp + vp
    }
    const byDay = {}
    const courses = new Set()
    for (const [col, field] of [[qCol, 'authorEmail'], [rCol, 'authorEmail'], [mCol, 'ownerEmail'], [vCol, 'ownerEmail']]) {
      if (!col) continue
      const rows = await col.aggregate([
        { $match: { [field]: email, ...approvedMatch } },
        {
          $group: {
            _id: {
              day: { $substr: [{ $toString: '$createdAt' }, 0, 10] },
              course: { $ifNull: ['$courseCode', 'General'] },
            },
            n: { $sum: 1 },
          },
        },
      ]).toArray().catch(() => [])
      for (const r of rows) {
        if (r._id?.course) courses.add(r._id.course)
        const k = r._id?.day
        if (k && /^\d{4}-\d{2}-\d{2}$/.test(k)) byDay[k] = (byDay[k] || 0) + r.n
      }
    }

    // Streak: consecutive active days ending today or yesterday (shared lib).
    const today = new Date()
    const streak = streakFromDayKeys(byDay)

    // Rank: shared contributor points ladder (same definition as the
    // leaderboard + tiers).
    let rank = null
    let totalContributors = 0
    try {
      const { pointsBy } = await computeTierHolders(await getTierSlots())
      const ordered = Object.entries(pointsBy || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      totalContributors = ordered.length
      const idx = ordered.findIndex(([e]) => e === email)
      if (idx >= 0) rank = idx + 1
    } catch {}

    const courseCount = courses.size
    // Contribution heatmap (18-week Mon-first grid) + medals, so public
    // profiles can lead with them for contributor roles.
    const heatToday = new Date()
    const heatKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const weeks = []
    {
      const cursor = new Date(heatToday)
      cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7) - 7 * 17)
      for (let w = 0; w < 18; w++) {
        const days = []
        for (let i = 0; i < 7; i++) {
          const k = heatKeyOf(cursor)
          days.push({ date: k, count: byDay[k] || 0 })
          cursor.setDate(cursor.getDate() + 1)
        }
        weeks.push(days)
      }
    }
    const bestDayCount = Math.max(0, ...Object.values(byDay))
    return NextResponse.json({
      totals: { total: approved + (isSelf ? pending : 0), approved, pending: isSelf ? pending : 0, courses: courseCount },
      streak,
      weeks,
      medals: medalsFor({ total: qTotal + rTotal + mTotal + vTotal, approved, courseCount, streak, bestDayCount }),
      courses: [...courses].sort(),
      rank,
      totalContributors,
    })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
