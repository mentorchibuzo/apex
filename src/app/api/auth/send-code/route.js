import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { getCollection } from '@/lib/db'
import { sendLoginCodeEmail } from '@/lib/email'

const CODE_TTL_MS = 10 * 60 * 1000
const RESEND_GAP_MS = 30 * 1000
const MAX_PER_HOUR = 5

function hash(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex')
}

function bad(msg, status = 400) {
  return NextResponse.json({ error: msg }, { status })
}

// POST /api/auth/send-code { email } — email-first sign-in. Generates a
// 6-digit code, stores only its hash (10-min expiry), emails the code.
export async function POST(request) {
  try {
    const { email } = await request.json().catch(() => ({}))
    const addr = String(email || '').toLowerCase().trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return bad('Enter a valid email address.')

    const codes = await getCollection('email_codes')
    const now = new Date()
    const recent = await codes
      .countDocuments({ email: addr, createdAt: { $gte: new Date(now.getTime() - 60 * 60 * 1000) } })
      .catch(() => 0)
    if (recent >= MAX_PER_HOUR) {
      return bad('Too many codes sent — try again in an hour.', 429)
    }
    const latest = await codes.find({ email: addr }).sort({ createdAt: -1 }).limit(1).toArray().catch(() => [])
    if (latest[0] && now.getTime() - new Date(latest[0].createdAt).getTime() < RESEND_GAP_MS) {
      return bad('Code just sent — wait a few seconds, then resend.', 429)
    }

    const code = String(Math.floor(100000 + Math.random() * 900000))
    await codes.insertOne({
      email: addr,
      codeHash: hash(code),
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      attempts: 0,
      createdAt: now,
    })

    try {
      await sendLoginCodeEmail(addr, code)
    } catch (e) {
      return bad('Could not send email — ' + (e?.message || 'try again.'), 500)
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    return bad('Could not send code — try again.', 500)
  }
}
