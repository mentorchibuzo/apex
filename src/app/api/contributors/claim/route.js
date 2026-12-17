import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'

// POST { taskKey, courseCode, type, action: 'claim'|'submitted'|'release' }
// Records that this contributor picked up a task (or finished/submitted it
// through the normal contribute flow) so the workspace can show progress.
// Claims are advisory progress markers only — the review pipeline stays
// the source of truth for approvals and points. A late "claim" never
// downgrades an already-submitted task.
export async function POST(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const email = String(user.email).toLowerCase()
    const body = await request.json().catch(() => ({}))
    const taskKey = String(body?.taskKey || '')
    const action = String(body?.action || 'claim')
    if (!/^[a-z_]+:.+/.test(taskKey)) {
      return NextResponse.json({ error: 'taskKey required' }, { status: 400 })
    }

    const col = await getCollection('contributor_claims')
    const now = new Date().toISOString()
    if (action === 'release') {
      await col.deleteOne({ userEmail: email, taskKey })
      return NextResponse.json({ ok: true, released: true })
    }

    const status = action === 'submitted' ? 'submitted' : 'claimed'
    const existing = await col.findOne({ userEmail: email, taskKey })
    if (existing?.status === 'submitted' && status === 'claimed') {
      return NextResponse.json({ ok: true, status: 'submitted' })
    }
    await col.updateOne(
      { userEmail: email, taskKey },
      {
        $set: {
          userEmail: email,
          taskKey,
          courseCode: body?.courseCode ? String(body.courseCode) : null,
          type: body?.type ? String(body.type) : null,
          status,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true }
    )
    return NextResponse.json({ ok: true, status })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Claim failed' }, { status: 500 })
  }
}
