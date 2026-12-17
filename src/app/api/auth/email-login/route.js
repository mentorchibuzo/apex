import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { signToken } from '@/lib/auth-server'
import { reviewProfile } from '@/lib/profile-review'

// Pilot configuration: while the auth wall is disabled site-wide,
// sign-in asserts identity by email alone and returns that account's
// session (creating the account if none exists). Trusted-space setting
// for the pilot only — proof-based sign-in (email codes via
// /api/auth/send-code + verify-code, or the Google/Firebase bridge)
// must be re-enabled before accounts are treated as protected.
export async function POST(request) {
  try {
    const { email } = await request.json().catch(() => ({}))
    const addr = String(email || '').toLowerCase().trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
    }

    const users = await getCollection('users')
    const now = new Date()
    let user = await users.findOne({ email: addr })
    let isNewUser = false
    if (!user) {
      isNewUser = true
      const res = await users.insertOne({
        email: addr,
        name: '',
        school: '',
        department: '',
        level: '',
        role: 'student',
        university: '',
        createdAt: now,
        admin: false,
        verified: true,
        avatar: '',
        avatarConfig: null,
        authProvider: 'email',
      })
      user = await users.findOne({ _id: res.insertedId })
    }

    const review = reviewProfile({
      school: user.school,
      department: user.department,
      level: user.level,
      avatar: user.avatar,
      avatarConfig: user.avatarConfig,
    })
    const token = signToken({ email: user.email, admin: !!user.admin }, '90d')

    return NextResponse.json({
      id: user._id.toString(),
      email: user.email,
      school: user.school || '',
      department: user.department || '',
      level: user.level || '',
      admin: !!user.admin,
      role: user.role || 'student',
      verified: true,
      name: user.name || '',
      avatar: user.avatar || '',
      avatarConfig: user.avatarConfig || null,
      token,
      isNewUser,
      needsSchool: review.needsSchool,
      needsDeptOrLevel: review.needsDept || review.needsLevel,
      needsAvatar: review.needsAvatar,
      needsReview: review.needsReview,
    })
  } catch (error) {
    return NextResponse.json({ error: 'Sign-in failed — try again.' }, { status: 500 })
  }
}
