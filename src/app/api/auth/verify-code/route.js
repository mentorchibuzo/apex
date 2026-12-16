import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { getCollection } from '@/lib/db'
import { signToken } from '@/lib/auth-server'
import { reviewProfile } from '@/lib/profile-review'

const MAX_ATTEMPTS = 5

function hash(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex')
}

function bad(msg, status = 400) {
  return NextResponse.json({ error: msg }, { status })
}

// POST /api/auth/verify-code { email, code } — checks the emailed code,
// then finds-or-creates the user and returns the standard Apex session
// (same shape as the Google bridge, so the client flow is identical).
export async function POST(request) {
  try {
    const { email, code } = await request.json().catch(() => ({}))
    const addr = String(email || '').toLowerCase().trim()
    const digits = String(code || '').replace(/\D/g, '')
    if (!addr || digits.length < 4) return bad('Enter the code from your email.')

    const codes = await getCollection('email_codes')
    const docs = await codes.find({ email: addr }).sort({ createdAt: -1 }).limit(1).toArray().catch(() => [])
    const doc = docs[0]
    if (!doc) return bad('No code for this email — request a new one.')
    if (new Date(doc.expiresAt).getTime() < Date.now()) {
      await codes.deleteOne({ _id: doc._id }).catch(() => {})
      return bad('Code expired — request a new one.')
    }
    if ((doc.attempts || 0) >= MAX_ATTEMPTS) {
      await codes.deleteOne({ _id: doc._id }).catch(() => {})
      return bad('Too many tries — request a new one.')
    }
    if (doc.codeHash !== hash(digits)) {
      await codes.updateOne({ _id: doc._id }, { $inc: { attempts: 1 } }).catch(() => {})
      return bad('Wrong code — check and try again.')
    }
    await codes.deleteMany({ email: addr }).catch(() => {})

    const now = new Date()
    const users = await getCollection('users')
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
        verified: true, // proved by receiving the code
        avatar: '',
        avatarConfig: null,
        authProvider: 'email',
      })
      user = await users.findOne({ _id: res.insertedId })
    } else {
      const heal = { verified: true, updatedAt: now }
      if (!user.authProvider) heal.authProvider = 'email'
      else if (!String(user.authProvider).includes('email')) heal.authProvider = user.authProvider + '+email'
      await users.updateOne({ _id: user._id }, { $set: heal }).catch(() => {})
      user = await users.findOne({ _id: user._id })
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
    return bad('Sign-in failed — try again.', 500)
  }
}
