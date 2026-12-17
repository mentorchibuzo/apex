import { NextResponse } from 'next/server'
import { getUserFromToken } from '@/lib/auth-server'

// Bulk past-question intake: a contributor pastes a whole paper as plain
// text; the model converts it into structured bank questions, batch by
// batch so fidelity stays high and nothing is invented. Validation rules
// mirror POST /api/contribute/questions exactly, so anything returned
// here can be submitted there unchanged after the contributor reviews it
// in the editable preview. This endpoint parses only — it never writes.
export const dynamic = 'force-dynamic'

const MAX_BATCHES = 8
const BATCH_CHARS = 3500

function canContribute(user) {
  return !!user && (!!user.admin || ['editor', 'official', 'admin'].includes(user.role))
}

function chunkText(text) {
  const paras = String(text || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
  const chunks = []
  let cur = ''
  for (const p of paras) {
    if (cur && cur.length + p.length + 2 > BATCH_CHARS) { chunks.push(cur); cur = p }
    else cur = cur ? `${cur}\n\n${p}` : p
  }
  if (cur) chunks.push(cur)
  return chunks.length ? chunks : [String(text || '').trim().slice(0, 12000)].filter(Boolean)
}

async function aiParseBatch(chunk, courseCode, topic) {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return null
  const model = process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash-lite'
  const prompt = `You convert raw past-exam question text into structured bank questions.

Rules:
- Preserve each question's wording and options faithfully. NEVER invent questions, options or answers that are not in the text.
- If a correct answer is given in the text, use it. If none is given, set correctAnswer to null.
- If an explanation is present, include it; otherwise set explanation to null.
- Classify each item: "sba" when it has lettered options, "fib" when it is a fill-in-the-blank (___). Skip text that is not an exam question.
- Return ONLY a JSON array: [{"question":"...","questionType":"sba"|"fib","options":{"a":"...","b":"..."}|null,"correctAnswer":"a"|null,"blankAnswers":["..."]|null,"explanation":"..."|null}]

Course: ${courseCode || 'unknown'}${topic ? `\nTopic: ${topic}` : ''}

Text:
<<<${chunk}>>>`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 45000)
  let res
  try {
    res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.FRONTEND_URL || 'https://gss-quiz.workers.dev',
        'X-Title': 'Apex Bulk Import',
      },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.2, max_tokens: 2000 }),
    })
  } catch { return null } finally { clearTimeout(timer) }
  if (!res.ok) return null
  const data = await res.json().catch(() => ({}))
  const text = data.choices?.[0]?.message?.content || ''
  const m = text.match(/\[[\s\S]*\]/)
  if (!m) return []
  try { const arr = JSON.parse(m[0]); return Array.isArray(arr) ? arr : [] } catch { return [] }
}

function validateItem(raw) {
  const questionType = raw?.questionType === 'fib' ? 'fib' : 'sba'
  const question = String(raw?.question || '').trim()
  if (question.length < 10) return null
  const explanation = String(raw?.explanation || '').trim()
  if (questionType === 'fib') {
    const blankAnswers = (Array.isArray(raw?.blankAnswers) ? raw.blankAnswers : [raw?.blankAnswers])
      .map(s => String(s || '').trim()).filter(Boolean)
    if (!blankAnswers.length) return null
    return { questionType, question, blankAnswers, explanation: explanation || '', needsReview: false }
  }
  const rawOpts = raw?.options && typeof raw.options === 'object' ? raw.options : {}
  const options = {}
  for (const key of Object.keys(rawOpts).sort()) {
    const v = String(rawOpts[key] || '').trim()
    if (v) options[key.toLowerCase()] = v
  }
  if (Object.keys(options).length < 2) return null
  let correctAnswer = String(raw?.correctAnswer || '').trim().toLowerCase().slice(0, 1)
  if (!options[correctAnswer]) correctAnswer = null
  return { questionType, question, options, correctAnswer, explanation: explanation || '', needsReview: !correctAnswer }
}

export async function POST(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!canContribute(user)) return NextResponse.json({ error: 'Contributor only' }, { status: 403 })

    const body = await request.json().catch(() => ({}))
    const text = String(body?.text || '').trim()
    const courseCode = String(body?.courseCode || '').trim() || null
    const topic = String(body?.topic || '').trim() || null
    if (text.length < 50) return NextResponse.json({ error: 'Paste at least one full question (with its answer if you have it).' }, { status: 400 })
    if (!process.env.OPENROUTER_API_KEY) {
      return NextResponse.json({ error: 'AI parsing is unavailable right now — no model is configured on the server.' }, { status: 503 })
    }

    const allChunks = chunkText(text)
    const truncated = allChunks.length > MAX_BATCHES
    const chunks = allChunks.slice(0, MAX_BATCHES)

    const questions = []
    let skipped = 0
    for (const chunk of chunks) {
      const parsed = await aiParseBatch(chunk, courseCode, topic).catch(() => null)
      if (!parsed) continue
      for (const raw of parsed) {
        const clean = validateItem(raw)
        if (clean) questions.push(clean)
        else skipped++
      }
    }

    return NextResponse.json({ questions, skipped, batches: chunks.length, truncated })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Bulk parse failed' }, { status: 500 })
  }
}
