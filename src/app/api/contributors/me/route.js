import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { POINTS_PER_MATERIAL, POINTS_PER_REVIEW, POINTS_PER_FLASHCARD, programmeCodeOf, computeTierHolders, ORGANIZER_ORDER, earnedReviewerInfo, meritProgressFor } from '@/lib/contributor-tasks'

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
    const [contributionsCount, publicCount, recentDocs, claimDocs, activityDocs, qCount, qRecentDocs, qActivityDocs, reviewCount, readingsLive, questionsLive, readingsCount, cardsLive] = await Promise.all([
      mats.countDocuments(mine).catch(() => 0),
      mats.countDocuments({ ...mine, ...PUBLIC_MATCH }).catch(() => 0),
      mats.find(mine).sort({ createdAt: -1 }).limit(8)
        .project({ title: 1, fileName: 1, itemKind: 1, courseCode: 1, createdAt: 1, isPublic: 1, url: 1, status: 1, reviewedAt: 1, topic: 1, thumb: 1 })
        .toArray().catch(() => []),
      getCollection('contributor_claims').then(cc => cc.find({ userEmail: email }).toArray()).catch(() => []),
      mats.find(mine).project({ createdAt: 1 }).toArray().catch(() => []),
      // Past questions live in their own collection — merge them into the
      // same contributions list so their review stage is trackable too.
      getCollection('questions').then(cc => cc.countDocuments({ authorEmail: email })).catch(() => 0),
      getCollection('questions').then(cc => cc.find({ authorEmail: email }).sort({ createdAt: -1 }).limit(8)
        .project({ question: 1, questionType: 1, courseCode: 1, section: 1, status: 1, reviewedAt: 1, createdAt: 1 })
        .toArray()).catch(() => []),
      getCollection('questions').then(cc => cc.find({ authorEmail: email }).project({ createdAt: 1 }).toArray()).catch(() => []),
      // Completed reviews by me (reviewer tier): approve/decline both count.
      Promise.all(['questions', 'readings', 'user_materials'].map(name =>
        (name === 'user_materials' ? mats : null) || getCollection(name).catch(() => null)
      )).then(cols => Promise.all(
        cols.map(c => (c ? c.countDocuments({ reviewedBy: email, status: { $ne: 'pending' } }).catch(() => 0) : Promise.resolve(0)))
      ).then(ns => ns.reduce((a, b) => a + b, 0))).catch(() => 0),
      // Approved notes + past questions earn the same 10 pts as an
      // approved material — counting only user_materials here meant
      // those contributions moved the author's points by zero.
      getCollection('readings').then(cc => cc.countDocuments({ authorEmail: email, status: { $nin: ['pending', 'rejected', 'revoked'] } })).catch(() => 0),
      getCollection('questions').then(cc => cc.countDocuments({ authorEmail: email, status: { $nin: ['pending', 'rejected', 'revoked'] } })).catch(() => 0),
      getCollection('readings').then(cc => cc.countDocuments({ authorEmail: email })).catch(() => 0),
      // Authored flashcards: small creation credit (2 pts each).
      getCollection('theory_references').then(cc => cc.countDocuments({ authorEmail: email, status: { $nin: ['pending', 'rejected', 'revoked'] } })).catch(() => 0),
    ])

    // Contribution activity (GitHub-style): uploads per day, last 364 days.
    // createdAt is an ISO string on API uploads but a Date on seeded docs —
    // bucket in JS so both count.
    const dayCounts = {}
    const cutoff = Date.now() - 364 * 86400000
    for (const d of [...activityDocs, ...qActivityDocs]) {
      const t = new Date(d.createdAt).getTime()
      if (!Number.isFinite(t) || t < cutoff) continue
      const key = new Date(t).toISOString().slice(0, 10)
      dayCounts[key] = (dayCounts[key] || 0) + 1
    }
    const activity = Object.entries(dayCounts).map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date))

    const claims = {}
    for (const cl of claimDocs) claims[cl.taskKey] = cl.status

    // Attained Apex Go tiers (capacity-filtered): reviewer is unlimited
    // (appointed officials/admins, or EARNED at 100+ lifetime pts with
    // ≥60% approval); organizer tiers are slot-limited — see contributor-tasks.
    let isReviewer = !!user.admin || ['official', 'admin'].includes(user.role || '')
    let myTiers = []
    let progression = null
    let reviewerProgress = null
    try {
      const snap = await computeTierHolders()
      const { holders } = snap
      const earned = earnedReviewerInfo(email, snap.pointsBy, snap.decidedBy)
      reviewerProgress = { ...earned, ratePct: earned.rate === null ? null : Math.round(earned.rate * 100) }
      if (earned.earned) isReviewer = true
      progression = meritProgressFor(email, snap)
      myTiers = [
        ...(applied ? ['contributor'] : []),
        ...(isReviewer ? ['reviewer'] : []),
        ...ORGANIZER_ORDER.filter(t => holders[t]?.has(email)),
      ]
    } catch {}

    // Organizer-assigned tasks waiting on this contributor.
    const assignedTasks = await getCollection('organizer_tasks')
      .then(c => c.find({ assigneeEmail: email, status: 'open' }).sort({ createdAt: -1 }).limit(20).toArray())
      .then(docs => docs.map(t => ({
        id: String(t._id), title: t.title, details: t.details || '', courseCode: t.courseCode || null,
        createdByName: t.createdByName || '', dueAt: t.dueAt || null, createdAt: t.createdAt || null,
      })))
      .catch(() => [])

    return NextResponse.json({
      assignedTasks,
      applied,
      isContributor: applied,
      // Reviewer: appointed officials/admins, or earned (100+ pts, ≥60% approval).
      isReviewer,
      progression,
      reviewerProgress,
      tiers: myTiers,
      role: user.role || 'student',
      admin: !!user.admin,
      name: user.name || '',
      email,
      department: user.department || '',
      level: user.level || '',
      programmeCode: programmeCodeOf(user.department),
      points: (publicCount + readingsLive + questionsLive) * POINTS_PER_MATERIAL + cardsLive * POINTS_PER_FLASHCARD + reviewCount * POINTS_PER_REVIEW,
      reviewPoints: reviewCount * POINTS_PER_REVIEW,
      reviewsCount: reviewCount,
      contributionsCount: contributionsCount + qCount + readingsCount + cardsLive,
      recent: [
        ...recentDocs.map(m => ({
          id: String(m._id),
          src: 'material',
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
        ...qRecentDocs.map(q => {
          const status = q.status || null
          return {
            id: String(q._id),
            src: 'question',
            title: String(q.question || 'Past question').slice(0, 200),
            itemKind: 'question',
            questionType: q.questionType || 'sba',
            courseCode: q.courseCode || null,
            topic: q.section || null,
            thumb: null,
            createdAt: q.createdAt || null,
            status,
            reviewedAt: q.reviewedAt || null,
            isPublic: !['pending', 'rejected', 'revoked'].includes(status),
            url: null,
          }
        }),
      ]
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, 8),
      claims,
      activity,
    })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load your contributor state' }, { status: 500 })
  }
}
