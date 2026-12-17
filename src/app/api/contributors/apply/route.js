import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'

const CONTRIBUTOR_ROLES = ['editor', 'official', 'admin']

// POST — become a contributor. Auto-accepted for now (MVP): records an
// approved request in the existing contributor_requests pipeline and
// flips the user to editor, exactly like an admin approval would.
// Idempotent: re-applying returns the existing approval, and the role
// flip is a no-op for editors/admins.
export async function POST(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const email = String(user.email).toLowerCase()
    if (user.admin || CONTRIBUTOR_ROLES.includes(user.role)) {
      return NextResponse.json({ ok: true, applied: true, already: true, role: user.role || 'admin' })
    }

    const now = new Date().toISOString()
    const col = await getCollection('contributor_requests')
    const approved = await col.findOne({ email, status: 'approved' })
    if (!approved) {
      const pending = await col.findOne({ email, status: 'pending' })
      if (pending) {
        await col.updateOne({ _id: pending._id }, { $set: { status: 'approved', decidedBy: 'auto-accept', decidedAt: now, updatedAt: now } })
      } else {
        await col.insertOne({
          email,
          name: user.name || '',
          department: user.department || '',
          level: user.level || '',
          note: 'Auto-accepted (MVP)',
          status: 'approved',
          decidedBy: 'auto-accept',
          decidedAt: now,
          createdAt: now,
          updatedAt: now,
        })
      }
    }

    const users = await getCollection('users')
    await users.updateOne({ email }, { $set: { role: 'editor', updatedAt: now } })
    return NextResponse.json({ ok: true, applied: true, role: 'editor' })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Apply failed' }, { status: 500 })
  }
}
