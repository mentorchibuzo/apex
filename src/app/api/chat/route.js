// Alex chat API — the hybrid tutor backend.
// Pipeline: deterministic rule engine (quizzes, roadmaps, key dates,
// answer checking; works with no model key) → OpenRouter tool-calling
// agent grounded in the course bank → legacy marker parsing → helpful
// fallback. Structured replies travel as validated `blocks`
// (guided_step / roadmap / key_dates); every payload is sanitized
// server-side before the client renders it.
import { NextResponse } from 'next/server'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { composePredictions } from '@/lib/predictor'
import { resolveAiConfig } from '@/lib/openrouter'
import { getBaseUrl } from '@/lib/base-url'

const COURSE_ALIASES = {
  'phy 102': 'PHY 102', 'physics ii': 'PHY 102', 'gen phys ii': 'PHY 102', 'general physics ii': 'PHY 102',
  'phy 108': 'PHY 108', 'physics 108': 'PHY 108', 'physics for engineers': 'PHY 108',
  'chm 101': 'CHM 101', 'chemistry': 'CHM 101', 'general chemistry': 'CHM 101',
  'gss 101': 'GSS 101', 'use of english': 'GSS 101', 'english': 'GSS 101',
  'gss 112': 'GSS 112', 'gst 112': 'GSS 112', 'nigerian people': 'GSS 112', 'nigeria culture': 'GSS 112', 'citizenship': 'GSS 112',
  'gss 212': 'GSS 212', 'philosophy': 'GSS 212', 'logic': 'GSS 212',
  'sta 111': 'STA 111', 'statistics': 'STA 111', 'intro to stats': 'STA 111',
  'ins 202': 'INS 202', 'insurance': 'INS 202',
  'cos 202': 'COS 202', 'computer org': 'COS 202', 'computer organization': 'COS 202',
  'csc 102': 'CSC 102', 'problem solving': 'CSC 102', 'intro to problem solving': 'CSC 102',
  'csc 162': 'CSC 162', 'electronics': 'CSC 162', 'computer hardware': 'CSC 162',
  'csc 182': 'CSC 182', 'c++': 'CSC 182', 'computer lab': 'CSC 182',
  'csc 282': 'CSC 282', 'data structures': 'CSC 282',
}

function normalizeCourse(input) {
  const key = (input || '').trim().toLowerCase()
  if (COURSE_ALIASES[key]) return COURSE_ALIASES[key]
  const match = key.match(/^([a-z]+)\s*(\d+)$/)
  if (match) return match[1].toUpperCase() + ' ' + match[2]
  return null
}

async function fetchQuestion(courseCode) {
  const questionsCol = await getCollection('questions')
  const total = await questionsCol.countDocuments({ courseCode })
  if (total === 0) return null
  const skip = Math.floor(Math.random() * total)
  const docs = await questionsCol.find({ courseCode }).skip(skip).limit(1).toArray()
  return docs[0] || null
}

async function queryAI(messages) {
  const cfg = resolveAiConfig()
  const { apiKey, baseUrl, model } = cfg
  if (!apiKey) return null

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30000)
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.FRONTEND_URL || 'https://gss-quiz.workers.dev',
        'X-Title': 'Apex Tutor',
      },
      body: JSON.stringify({ model, messages, temperature: 0.7, max_tokens: 2048 }),
    })

    if (!res.ok) return null
    const data = await res.json()
    return data.choices?.[0]?.message?.content || null
  } catch { return null } finally { clearTimeout(timer) }
}

async function loadHistory(email, sessionId = null, limit = 30) {
  const col = await getCollection('chat_messages')
  const filter = { userEmail: email }
  if (sessionId === 'legacy') {
    filter.$or = [{ sessionId: { $exists: false } }, { sessionId: null }]
  } else if (sessionId) {
    filter.sessionId = sessionId
  }
  return col.find(filter).sort({ createdAt: -1 }).limit(limit).toArray()
}

async function saveMessage(email, role, text, sessionId = null) {
  const col = await getCollection('chat_messages')
  const doc = { userEmail: email, role, text, createdAt: new Date().toISOString() }
  if (sessionId) doc.sessionId = sessionId
  await col.insertOne(doc)
}

async function handleTodoAction(action, user) {
  const col = await getCollection('todos')
  if (action === 'list') {
    const todos = await col.find({ userEmail: user.email, done: false }).sort({ createdAt: -1 }).limit(10).toArray()
    if (todos.length === 0) return "You don't have any pending todos."
    return todos.map((t, i) => `${i + 1}. ${t.text}`).join('\n')
  }
  if (action.startsWith('add:')) {
    const text = action.slice(4).trim()
    if (!text) return "What should I add to your todo?"
    await col.insertOne({ userEmail: user.email, text, done: false, createdAt: new Date().toISOString() })
    return `Added "${text}" to your todo list.`
  }
  if (action.startsWith('done:')) {
    const num = parseInt(action.slice(5).trim())
    const todos = await col.find({ userEmail: user.email, done: false }).sort({ createdAt: -1 }).limit(10).toArray()
    const target = todos[num - 1]
    if (!target) return `Todo #${num} not found.`
    await col.updateOne({ _id: target._id }, { $set: { done: true } })
    return `Marked "${target.text}" as done. ✅`
  }
  if (action === 'clear') {
    await col.deleteMany({ userEmail: user.email, done: true })
    return 'Cleared all completed todos.'
  }
  return null
}

// Last AI failure, surfaced to admins (chat response `aiError` field +
// GET ?ai-status=1) instead of being swallowed into canned fallbacks —
// a dead provider (e.g. OpenRouter 402 insufficient credits) otherwise
// looks exactly like "Alex is dumb" with no visible reason.
let lastAiError = null
function noteAiError(path, e) {
  lastAiError = { at: new Date().toISOString(), path, message: String(e?.message || e).slice(0, 500) }
  console.error(`[alex] ${path} failed —`, lastAiError.message)
}

// Keep a simple in-memory session for active quiz tracking
const sessions = new Map()
function getSession(email) {
  if (!email) return null
  if (!sessions.has(email)) sessions.set(email, {})
  return sessions.get(email)
}

// ---------- Agent tools: real abilities, not pattern matching ----------
// The model calls these via OpenRouter function-calling; results feed back
// into the reply. Everything runs server-side against our own DB.

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_library',
      description: 'Search the Apex study bank (videos, notes, PDFs, theory Q&A) for anything. Use this to pull real materials instead of guessing.',
      parameters: { type: 'object', properties: { query: { type: 'string', description: 'What to search for, e.g. "photosynthesis" or "COS 202 arrays"' } }, required: ['query'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_topic_content',
      description: 'Pull the actual study content (key points, theory questions, notes) for a course topic. Ground explanations in this, never invent facts the bank already has.',
      parameters: { type: 'object', properties: { courseCode: { type: 'string', description: 'e.g. "PHY 102", "CYB 201"' }, topic: { type: 'string', description: 'Topic title or keywords' } }, required: ['courseCode'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_quiz_question',
      description: 'Fetch a REAL past question from the bank for a timed quiz. Always use this for quizzes — never invent questions.',
      parameters: { type: 'object', properties: { courseCode: { type: 'string', description: 'e.g. "GSS 112"' }, topic: { type: 'string', description: 'Optional topic to narrow down' } }, required: ['courseCode'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_todos',
      description: 'Manage the student todo list: add an item, list open items, mark one done by its number, or clear completed.',
      parameters: { type: 'object', properties: { action: { type: 'string', enum: ['add', 'list', 'done', 'clear'] }, text: { type: 'string', description: 'Todo text for add' }, index: { type: 'number', description: 'Todo number for done (from list)' } }, required: ['action'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_my_progress',
      description: 'See how the student is doing: completions per course and open todos. Use it to personalize guidance ("you\'ve done 12 in CYB 201, weak in...").',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_courses',
      description: 'List available course codes and titles in the bank.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_my_courses',
      description: "List the STUDENT'S OWN courses from their study plan (codes, titles, topic counts). Call this first whenever they say 'my course' without naming one.",
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browse_questions',
      description: 'Pull a set of real bank questions for a course (optionally narrowed by topic keywords). Use to show past questions or build practice sets.',
      parameters: { type: 'object', properties: { courseCode: { type: 'string' }, topic: { type: 'string' }, limit: { type: 'number' } }, required: ['courseCode'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'predict_questions',
      description: 'Predict likely exam questions for a course/topic using frequency, recency, concept-coverage and format analysis of the bank. Returns a predictions component (topics, confidence, evidence) to show the student — introduce it briefly, do not re-list the questions.',
      parameters: { type: 'object', properties: { courseCode: { type: 'string' }, topic: { type: 'string' }, count: { type: 'number' } }, required: ['courseCode'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'save_generated',
      description: 'STORE content you just generated (lesson, flashcards, study plan, quiz, notes) into the student\'s personal generated library, when they ask to keep/save/store it. Pass the content as payload.',
      parameters: { type: 'object', properties: { kind: { type: 'string', enum: ['lesson', 'flashcards', 'plan', 'quiz', 'notes', 'table', 'checklist', 'code'] }, title: { type: 'string' }, courseCode: { type: 'string' }, topic: { type: 'string' }, payload: { type: 'object', description: 'The generated content to store (lesson text, flashcards, study plan, etc.)' } }, required: ['kind', 'title', 'payload'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_generated_content',
      description: 'List what you previously saved for this student (titles, kinds, dates).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_generated_content',
      description: 'Pull back one full saved item by id so you can show, quiz on, or extend it.',
      parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    },
  },
]

function escapeRegExp(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function toolSearchLibrary(args) {
  const words = String(args?.query || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2)
  if (!words.length) return { text: 'No search terms.' }
  const rx = new RegExp(words.map(escapeRegExp).join('|'), 'i')
  const [videos, readings, theory] = await Promise.all([
    getCollection('videos').then(c => c.find({ title: rx }).limit(5).toArray()).catch(() => []),
    getCollection('readings').then(c => c.find({ title: rx }).limit(5).toArray()).catch(() => []),
    getCollection('theory_references').then(c => c.find({ $or: [{ question: rx }, { keywords: rx }] }).limit(5).toArray()).catch(() => []),
  ])
  const out = {
    videos: videos.map(v => ({ title: v.title, courseCode: v.courseCode || null, url: v.url || null })),
    notes: readings.map(r => ({ title: r.title, courseCode: r.courseCode || null })),
    theory: theory.map(t => ({ question: t.question, courseCode: t.courseCode || null })),
  }
  const n = out.videos.length + out.notes.length + out.theory.length
  if (!n) return { text: `Nothing in the bank matches "${args.query}".` }
  return { text: JSON.stringify(out) }
}

async function toolTopicContent(args) {
  const raw = String(args?.courseCode || '')
  const courseCode = normalizeCourse(raw) || raw.trim().toUpperCase()
  const topic = String(args?.topic || '').toLowerCase()
  const toks = topic.split(/[^a-z0-9]+/).filter(w => w.length > 2)
  const refsCol = await getCollection('theory_references')
  let refs = await refsCol.find({ courseCode }).toArray().catch(() => [])
  if (toks.length) {
    refs = refs.filter(r => {
      const hay = `${r.question || ''} ${(r.mainConcepts || []).join(' ')} ${(r.keywords || []).join(' ')}`.toLowerCase()
      return toks.some(t => hay.includes(t))
    })
  }
  const readingsCol = await getCollection('readings')
  let readings = await readingsCol.find({ courseCode }).limit(20).toArray().catch(() => [])
  if (toks.length) {
    readings = readings.filter(r => toks.some(t => String(r.title || '').toLowerCase().includes(t)))
  }
  const keyPoints = [...new Set(refs.flatMap(r => r.mainConcepts || []))].slice(0, 10)
  const out = {
    courseCode,
    topic: args?.topic || null,
    keyPoints,
    questions: refs.slice(0, 8).map(r => r.question),
    markingHints: refs.slice(0, 5).map(r => String(r.referenceAnswer || '').slice(0, 600)).filter(Boolean),
    readings: readings.slice(0, 3).map(r => ({ title: r.title, excerpt: String(r.content || '').slice(0, 800) })),
  }
  if (!keyPoints.length && !out.questions.length && !out.readings.length) {
    return { text: `No bank content for ${courseCode}${topic ? ` on "${args.topic}"` : ''}.` }
  }
  return { text: JSON.stringify(out) }
}

async function toolMyCourses(ctx) {
  if (!ctx?.user) return { text: 'The student is not signed in — ask which course they mean, or list the bank with list_courses.' }
  try {
    const base = getBaseUrl();
    const r = await fetch(`${base}/api/plans?email=${encodeURIComponent(ctx.user.email)}`, { cache: 'no-store' });
    const p = await r.json().catch(() => null);
    if (!p?.supported || !Array.isArray(p.courses) || !p.courses.length) return { text: 'Could not load the study plan.' };
    const mine = p.courses.map(c => ({ code: c.code, title: c.title || '', topics: (c.topics || []).length }));
    return { text: JSON.stringify(mine) };
  } catch {
    return { text: 'Could not load the study plan right now.' };
  }
}

async function toolBrowseQuestions(args) {
  const raw = String(args?.courseCode || '');
  const courseCode = normalizeCourse(raw) || raw.trim().toUpperCase();
  if (!courseCode) return { text: 'Which course?' };
  const topic = String(args?.topic || '').toLowerCase();
  const toks = topic.split(/[^a-z0-9]+/).filter(w => w.length > 2);
  const limit = Math.min(Math.max(Number(args?.limit) || 10, 1), 20);
  const col = await getCollection('questions');
  let docs = await col.find({ courseCode }).limit(60).toArray().catch(() => []);
  if (toks.length) {
    docs = docs.filter(d => toks.some(t => String(d.question || '').toLowerCase().includes(t)));
  }
  docs = docs.slice(0, limit);
  if (!docs.length) return { text: `No bank questions for ${courseCode}${topic ? ` on "${args.topic}"` : ''}.` };
  const out = docs.map((d, i) => ({
    n: i + 1,
    question: d.question,
    options: d.options || null,
    correctAnswer: d.correctAnswer || null,
    section: d.section || null,
  }));
  return { text: JSON.stringify({ courseCode, count: out.length, questions: out }) };
}

async function toolPredict(args) {
  const raw = String(args?.courseCode || '');
  const courseCode = normalizeCourse(raw) || raw.trim().toUpperCase();
  if (!courseCode) return { text: 'Which course should I predict for?' };
  const topic = String(args?.topic || '');
  const count = Math.min(Math.max(Number(args?.count) || 8, 1), 12);
  try {
    const { analysis, predictions, mode } = await composePredictions(courseCode, count, { topic });
    if (!predictions.length) {
      return { text: `No bank data for ${courseCode} yet — I can't ground predictions for it. Teach it generally instead?` };
    }
    const block = sanitizePredictions({
      type: 'predictions',
      title: `Likely exam questions — ${courseCode}`,
      summary: `${analysis.totalQuestions} past questions analyzed${analysis.years ? ` · ${analysis.years.min}–${analysis.years.max}` : ''}`,
      mode,
      courseCode,
      analysis: { totalQuestions: analysis.totalQuestions, topicsAnalyzed: analysis.topics.length },
      items: predictions,
    });
    return {
      text: `(${predictions.length} predicted questions for ${courseCode}${topic ? ` on ${topic}` : ''} are shown to the student as a component with topics, confidence and evidence. Briefly introduce what it shows — do NOT re-list the questions as text.)`,
      block,
    };
  } catch {
    return { text: 'Prediction engine busy — try again in a bit.' };
  }
}

async function toolSaveGenerated(args, ctx) {
  if (!ctx?.user) return { text: 'The student is not signed in — generated content needs an account to save to.' };
  const kinds = new Set(['lesson', 'flashcards', 'plan', 'quiz', 'notes', 'table', 'checklist', 'code']);
  const kind = String(args?.kind || 'notes');
  const title = String(args?.title || 'Untitled').slice(0, 200);
  if (!kinds.has(kind)) return { text: `Unknown kind "${kind}".` };
  let payload = args?.payload ?? null;
  try {
    if (payload && JSON.stringify(payload).length > 60000) return { text: 'That content is too large to save — shorten it first.' };
  } catch {
    return { text: 'That content could not be saved.' };
  }
  const col = await getCollection('generated_content');
  const doc = {
    userEmail: ctx.user.email,
    kind,
    title,
    courseCode: args?.courseCode ? String(args.courseCode) : null,
    topic: args?.topic ? String(args.topic) : null,
    payload,
    createdAt: new Date().toISOString(),
  };
  try {
    const r = await col.insertOne(doc);
    return { text: `Saved "${title}" to the generated library.`, savedId: r.insertedId.toString() };
  } catch {
    return { text: 'Could not save right now.' };
  }
}

async function toolListGenerated(ctx) {
  if (!ctx?.user) return { text: 'The student is not signed in.' };
  const col = await getCollection('generated_content');
  const docs = await col.find({ userEmail: ctx.user.email }).sort({ createdAt: -1 }).limit(20).toArray().catch(() => []);
  if (!docs.length) return { text: 'Nothing saved yet — generate a lesson, plan or flashcards and ask me to keep it.' };
  return { text: JSON.stringify(docs.map(d => ({ id: String(d._id), kind: d.kind, title: d.title, courseCode: d.courseCode, topic: d.topic, createdAt: d.createdAt }))) };
}

async function toolGetGenerated(args, ctx) {
  if (!ctx?.user) return { text: 'The student is not signed in.' };
  const id = String(args?.id || '');
  if (!/^[a-f0-9]{24}$/i.test(id)) return { text: 'That id looks wrong — list the library first.' };
  try {
    const { ObjectId } = await import('mongodb');
    const col = await getCollection('generated_content');
    const doc = await col.findOne({ _id: new ObjectId(id), userEmail: ctx.user.email }).catch(() => null);
    if (!doc) return { text: 'Nothing saved under that id.' };
    return { text: JSON.stringify({ title: doc.title, kind: doc.kind, courseCode: doc.courseCode, topic: doc.topic, payload: doc.payload }).slice(0, 6000) };
  } catch {
    return { text: 'Could not pull that item.' };
  }
}

async function toolQuiz(args, ctx) {
  const raw = String(args?.courseCode || '')
  const courseCode = normalizeCourse(raw) || raw.trim().toUpperCase()
  const q = await fetchQuestion(courseCode)
  if (!q) return { text: `No bank questions for ${courseCode}.` }
  const optionsList = Object.entries(q.options || {}).map(([k, v]) => `${k.toUpperCase()}. ${v}`).join('\n')
  if (ctx?.session) {
    ctx.session.lastQuiz = { correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode }
  }
  const quizData = { id: q.id, question: q.question, options: q.options, correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode }
  return {
    text: `QUIZ_QUESTION ${JSON.stringify({ courseCode: q.courseCode, section: q.section || null, question: q.question, options: q.options })}`,
    quizData,
  }
}

async function toolTodos(args, ctx) {
  if (!ctx?.user) return { text: 'The student is not signed in — todos need an account.' }
  const a = String(args?.action || '')
  if (a === 'add') return { text: await handleTodoAction('add:' + String(args?.text || ''), ctx.user) || 'Todo noted.' }
  if (a === 'done') return { text: await handleTodoAction('done:' + String(args?.index || ''), ctx.user) || 'Todo updated.' }
  if (a === 'list') return { text: await handleTodoAction('list', ctx.user) || 'No todos.' }
  if (a === 'clear') return { text: await handleTodoAction('clear', ctx.user) || 'Cleared.' }
  return { text: 'Unknown todo action.' }
}

async function toolProgress(ctx) {
  if (!ctx?.user) return { text: 'The student is not signed in — no progress to show.' }
  const email = ctx.user.email
  const docs = await getCollection('completions').then(c => c.find({ email }).toArray()).catch(() => [])
  const byCourse = {}
  for (const d of docs) {
    const k = d.courseCode || 'General'
    byCourse[k] = (byCourse[k] || 0) + 1
  }
  const todos = await getCollection('todos').then(c => c.find({ userEmail: email, done: false }).sort({ createdAt: -1 }).limit(5).toArray()).catch(() => [])
  return { text: JSON.stringify({ totalCompletions: docs.length, byCourse, openTodos: todos.map(t => t.text) }) }
}

async function toolCourses() {
  const all = await getCollection('courses').then(c => c.find({}).sort({ code: 1 }).toArray()).catch(() => [])
  return { text: all.map(c => `${c.code} — ${c.title || ''}`).join('\n') || 'No courses listed.' }
}

async function executeTool(name, args, ctx) {
  try {
    if (name === 'search_library') return await toolSearchLibrary(args)
    if (name === 'get_topic_content') return await toolTopicContent(args)
    if (name === 'fetch_quiz_question') return await toolQuiz(args, ctx)
    if (name === 'manage_todos') return await toolTodos(args, ctx)
    if (name === 'get_my_progress') return await toolProgress(ctx)
    if (name === 'list_courses') return await toolCourses()
    if (name === 'get_my_courses') return await toolMyCourses(ctx)
    if (name === 'browse_questions') return await toolBrowseQuestions(args)
    if (name === 'predict_questions') return await toolPredict(args)
    if (name === 'save_generated') return await toolSaveGenerated(args, ctx)
    if (name === 'list_generated_content') return await toolListGenerated(ctx)
    if (name === 'get_generated_content') return await toolGetGenerated(args, ctx)
    return { text: `Unknown tool: ${name}` }
  } catch (e) {
    return { text: `Tool ${name} failed: ${e?.message || 'error'}` }
  }
}

// Interactive components: ONE deeply-built widget type (Perseus-style —
// narrow schema, strict validation, scored interaction), not a shallow
// library. The frontend registry renders only what passes here.
// Model output is treated as untrusted input: everything below is
// schema-checked, length-capped and color-validated; anything malformed
// is dropped silently rather than rendered.
const BLOCK_TYPES = new Set(['guided_step', 'roadmap', 'key_dates', 'predictions']);

const bstr = (v, max = 2000) => String(v ?? '').slice(0, max);

const hexColor = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : null);

function sanitizeRoadmap(b) {
  const weeks = [];
  for (const w of (Array.isArray(b?.weeks) ? b.weeks.slice(0, 16) : [])) {
    const items = (Array.isArray(w?.items) ? w.items : []).slice(0, 12)
      .map(it => ({ course: bstr(it?.course, 32), topic: bstr(it?.topic, 200), ...(hexColor(it?.color) ? { color: hexColor(it.color) } : {}) }))
      .filter(it => it.course && it.topic);
    if (!items.length) continue;
    weeks.push({
      week: Number.isFinite(Number(w.week)) ? Number(w.week) : weeks.length + 1,
      ...(w.label ? { label: bstr(w.label, 40) } : {}),
      ...(w.phase ? { phase: bstr(w.phase, 60) } : {}),
      ...(w.milestone ? { milestone: true } : {}),
      items,
    });
  }
  if (!weeks.length) return null;
  const courses = (Array.isArray(b.courses) ? b.courses : []).slice(0, 8)
    .map(cc => ({ code: bstr(cc?.code, 32), title: bstr(cc?.title, 120), ...(hexColor(cc?.color) ? { color: hexColor(cc.color) } : {}) }))
    .filter(cc => cc.code);
  return {
    type: 'roadmap',
    title: bstr(b.title, 120) || 'Semester roadmap',
    ...(b.summary ? { summary: bstr(b.summary, 300) } : {}),
    ...(courses.length ? { courses } : {}),
    weeks,
  };
}

const DATE_KINDS = new Set(['start', 'checkpoint', 'revision', 'exam', 'event']);

function sanitizeKeyDates(b) {
  const items = (Array.isArray(b?.items) ? b.items : []).slice(0, 12)
    .map(it => {
      const dateISO = typeof it?.dateISO === 'string' && !isNaN(Date.parse(it.dateISO)) ? it.dateISO.slice(0, 40) : null;
      return {
        label: bstr(it?.label, 160),
        ...(it?.when ? { when: bstr(it.when, 60) } : {}),
        ...(it?.badge ? { badge: bstr(it.badge, 16) } : {}),
        kind: DATE_KINDS.has(it?.kind) ? it.kind : 'event',
        ...(it?.courseCode ? { courseCode: bstr(it.courseCode, 32) } : {}),
        ...(hexColor(it?.color) ? { color: hexColor(it.color) } : {}),
        ...(dateISO ? { dateISO } : {}),
      };
    })
    .filter(it => it.label);
  if (!items.length) return null;
  return {
    type: 'key_dates',
    title: bstr(b.title, 120) || 'Key dates',
    ...(b.summary ? { summary: bstr(b.summary, 300) } : {}),
    ...(b.note ? { note: bstr(b.note, 300) } : {}),
    items,
  };
}

function sanitizePredictions(b) {
  const items = (Array.isArray(b?.items) ? b.items : []).slice(0, 12)
    .map(it => ({
      question: bstr(it?.question, 600),
      topic: bstr(it?.topic, 80),
      format: it?.format === 'mcq' ? 'mcq' : 'theory',
      confidence: Math.max(0, Math.min(100, Math.round(Number(it?.confidence) || 0))),
      ...(it?.basis ? { basis: bstr(it.basis, 200) } : {}),
      ...(it?.marks ? { marks: bstr(it.marks, 40) } : {}),
      ...(hexColor(it?.color) ? { color: hexColor(it.color) } : {}),
    }))
    .filter(it => it.question && it.topic);
  if (!items.length) return null;
  const totalQ = Number(b?.analysis?.totalQuestions);
  const topicsN = Number(b?.analysis?.topicsAnalyzed);
  return {
    type: 'predictions',
    title: bstr(b.title, 120) || 'Likely exam questions',
    ...(b.summary ? { summary: bstr(b.summary, 300) } : {}),
    mode: b.mode === 'bank' ? 'bank' : 'generated',
    ...(b.courseCode ? { courseCode: bstr(b.courseCode, 32) } : {}),
    ...(Number.isFinite(totalQ) ? { analysis: { totalQuestions: totalQ, topicsAnalyzed: Number.isFinite(topicsN) ? topicsN : 0 } } : {}),
    items,
  };
}

function sanitizeLessonOutline(b) {
  if (!b?.courseCode || !Array.isArray(b.topics)) return null;
  const topics = b.topics.slice(0, 24).map(t => {
    if (!t?.title) return null;
    const subtopics = (Array.isArray(t.subtopics) ? t.subtopics : [])
      .filter(s => typeof s === 'string' && s.trim())
      .map(s => s.slice(0, 90))
      .slice(0, 6);
    return {
      title: bstr(t.title, 200),
      state: ['done', 'next', 'todo'].includes(t.state) ? t.state : 'todo',
      ...(subtopics.length ? { subtopics } : {}),
    };
  }).filter(Boolean);
  if (!topics.length) return null;
  return {
    type: 'lesson_outline',
    title: bstr(b.title, 140) || bstr(b.courseCode, 32),
    courseCode: bstr(b.courseCode, 32),
    ...(b.courseTitle ? { courseTitle: bstr(b.courseTitle, 120) } : {}),
    topics,
  };
}

function sanitizeFlashcards(b) {
  if (!Array.isArray(b?.cards)) return null;
  const cards = b.cards.slice(0, 12).map(c => {
    const front = bstr(c?.front, 300);
    const back = bstr(c?.back, 500);
    return front && back ? { front, back } : null;
  }).filter(Boolean);
  if (cards.length < 2) return null;
  return {
    type: 'flashcards',
    title: bstr(b.title, 140) || 'Flashcards',
    ...(b.courseCode ? { courseCode: bstr(b.courseCode, 32) } : {}),
    cards,
  };
}

function sanitizePracticeSet(b) {
  if (!Array.isArray(b?.items)) return null;
  const items = b.items.slice(0, 8).map(it => {
    const question = bstr(it?.question, 600);
    const options = (Array.isArray(it?.options) ? it.options : [])
      .filter(o => typeof o === 'string' && o.trim())
      .map(o => o.slice(0, 300));
    const answer = it?.answer;
    if (!question || options.length < 2 || options.length > 5) return null;
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) return null;
    return {
      question,
      options,
      answer,
      ...(it.explanation ? { explanation: bstr(it.explanation, 700) } : {}),
      ...(it.topic ? { topic: bstr(it.topic, 120) } : {}),
    };
  }).filter(Boolean);
  if (items.length < 2) return null;
  return {
    type: 'practice_set',
    title: bstr(b.title, 140) || 'Practice set',
    ...(b.courseCode ? { courseCode: bstr(b.courseCode, 32) } : {}),
    items,
  };
}

function sanitizeExplainCard(b) {
  const title = bstr(b?.title, 200);
  const body = bstr(b?.body, 1000);
  const points = (Array.isArray(b?.points) ? b.points : [])
    .filter(p => typeof p === 'string' && p.trim())
    .map(p => p.slice(0, 180))
    .slice(0, 6);
  if (!title || (!body && !points.length)) return null;
  return {
    type: 'explain_card',
    title,
    ...(body ? { body } : {}),
    ...(points.length ? { points } : {}),
    ...(b.courseCode ? { courseCode: bstr(b.courseCode, 32) } : {}),
    source: b.source === 'reading' ? 'reading' : 'bank',
  };
}

function sanitizeCoursesGrid(b) {
  const courses = (Array.isArray(b?.courses) ? b.courses : []).slice(0, 36).map(c => {
    const code = bstr(c?.code, 32);
    return code ? { code, title: bstr(c?.title, 120) } : null;
  }).filter(Boolean);
  if (!courses.length) return null;
  return { type: 'courses_grid', title: bstr(b.title, 120) || 'Available courses', courses };
}

function sanitizeTodosCard(b) {
  const items = (Array.isArray(b?.items) ? b.items : []).slice(0, 12).map(t => {
    const id = bstr(t?.id, 64);
    const text = bstr(t?.text, 200);
    return id && text ? { id, text, done: !!t.done } : null;
  }).filter(Boolean);
  if (!items.length) return null;
  return { type: 'todos_card', title: bstr(b.title, 120) || 'My todos', items };
}

function sanitizeBlocks(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const b of arr.slice(0, 3)) {
    if (!b) continue;
    if (b.type === 'roadmap') {
      try { const r = sanitizeRoadmap(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'key_dates') {
      try { const r = sanitizeKeyDates(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'predictions') {
      try { const r = sanitizePredictions(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'lesson_outline') {
      try { const r = sanitizeLessonOutline(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'flashcards') {
      try { const r = sanitizeFlashcards(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'practice_set') {
      try { const r = sanitizePracticeSet(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'explain_card') {
      try { const r = sanitizeExplainCard(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'courses_grid') {
      try { const r = sanitizeCoursesGrid(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type === 'todos_card') {
      try { const r = sanitizeTodosCard(b); if (r) out.push(r); } catch {}
      continue;
    }
    if (b.type !== 'guided_step') continue;
    try {
      const input = b.input || {};
      const isNumeric = input.kind === 'numeric';
      let node = null;
      if (isNumeric) {
        if (typeof input.answer !== 'number' || !Number.isFinite(input.answer)) continue;
        node = { kind: 'numeric', answer: input.answer, ...(Number.isFinite(Number(input.tolerance)) && Number(input.tolerance) >= 0 ? { tolerance: Number(input.tolerance) } : {}) };
      } else {
        const options = Array.isArray(input.options) ? input.options.filter(o => typeof o === 'string').map(o => o.slice(0, 500)) : [];
        const answer = Number(input.answer);
        if (options.length < 2 || options.length > 5 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) continue;
        node = { kind: 'mcq', options, answer };
      }
      if (!b.question) continue;
      out.push({
        type: 'guided_step',
        ...(b.title ? { title: bstr(b.title, 120) } : {}),
        ...(b.setup ? { setup: bstr(b.setup, 1000) } : {}),
        ...(b.visual && b.visual.kind === 'bars' && Array.isArray(b.visual.items) ? {
          visual: {
            kind: 'bars',
            items: b.visual.items.slice(0, 6).map(it => ({ label: bstr(it?.label, 80), value: Number(it?.value) })).filter(it => it.label && Number.isFinite(it.value)),
            ...(b.visual.caption ? { caption: bstr(b.visual.caption, 300) } : {}),
          },
        } : {}),
        question: bstr(b.question, 500),
        input: node,
        ...(b.hint ? { hint: bstr(b.hint, 600) } : {}),
        ...(b.explain ? { explain: bstr(b.explain, 1200) } : {}),
      });
    } catch {}
  }
  return out;
}

// Model appends ```apex [...] fences; validated, stripped from saved text.
function extractApexBlocks(text) {
  const blocks = [];
  const cleaned = String(text || '').replace(/```apex\s*([\s\S]*?)```/gi, (m, json) => {
    try {
      const arr = JSON.parse(json.trim());
      blocks.push(...sanitizeBlocks(arr));
    } catch {}
    return '';
  });
  return { text: cleaned.trim(), blocks: blocks.slice(0, 3) };
}

// ---------- Deterministic engine: generated components, no model needed ----------
// High-value intents (roadmaps, key dates) are answered deterministically
// from the real curriculum bank — the student's own plan courses when
// signed in. Deterministic-first ordering keeps these paths fast,
// consistent and available even when the model is unreachable; the LLM
// handles open-ended tutoring further below.
const ROADMAP_INTENT = /\b(roadmap|road map|semester plan|study plan|study roadmap|plan (for )?(this|the) semester|timetable|study schedule)\b/i;

function extractCourseCodeFromText(text) {
  const m = String(text || '').toUpperCase().match(/\b([A-Z]{2,4})\s?(\d{3})\b/);
  if (!m) return null;
  return normalizeCourse(`${m[1]} ${m[2]}`) || `${m[1]} ${m[2]}`;
}

async function resolveCourseCodes(user, requestedCode) {
  let courseCodes = [];
  let planTopics = null;
  if (requestedCode) {
    courseCodes = [requestedCode];
  } else if (user?.email) {
    try {
      const base = getBaseUrl();
      const r = await fetch(`${base}/api/plans?email=${encodeURIComponent(user.email)}`, { cache: 'no-store' });
      const p = await r.json().catch(() => null);
      if (p?.supported && Array.isArray(p.courses) && p.courses.length) {
        courseCodes = p.courses.map(cc => cc.code).filter(Boolean);
        planTopics = {};
        for (const cc of p.courses) {
          const titles = (cc.topics || []).map(t => (typeof t === 'string' ? t : (t?.title || t?.name))).filter(Boolean);
          if (titles.length) planTopics[cc.code] = titles;
        }
      }
    } catch {}
  }
  if (!courseCodes.length) {
    // Fallback: the student's level (first digit, e.g. "200" -> 2xx codes),
      // preferring computing prefixes: the largest programme family in the catalogue.
    const topicsCol = await getCollection('curriculum_topics');
    const lvlDigit = String(user?.level || '').match(/\d/)?.[0] || null;
    let codes = (await topicsCol.aggregate([{ $group: { _id: '$courseCode' } }, { $sort: { _id: 1 } }]).toArray().catch(() => []))
      .map(d => d._id).filter(Boolean);
    if (lvlDigit) {
      const mine = codes.filter(cd => (String(cd).match(/\d{3}/)?.[0]?.[0] || '') === lvlDigit);
      if (mine.length) codes = mine;
    }
    const computing = codes.filter(cd => /^(COS|CSC|IFT|CYB|ICT|INS)\s/i.test(cd));
    courseCodes = (computing.length ? computing : codes).slice(0, 6);
  }
  return { courseCodes, planTopics };
}

async function buildRoadmapBlock(user, requestedCode) {
  try {
    const topicsCol = await getCollection('curriculum_topics');
    const { courseCodes, planTopics } = await resolveCourseCodes(user, requestedCode);
    if (!courseCodes.length) return null;

    const meta = {};
    try {
      const all = await getCollection('courses').then(cc2 => cc2.find({ code: { $in: courseCodes } }).toArray());
      for (const m of all) meta[m.code] = m;
    } catch {}

    const perCourse = [];
    for (const code of courseCodes) {
      let titles = planTopics?.[code] || null;
      if (!titles?.length) {
        const docs = await topicsCol.find({ courseCode: code }).sort({ order: 1 }).toArray().catch(() => []);
        titles = docs.map(d => d.title || d.name).filter(Boolean);
      }
      if (titles?.length) perCourse.push({ code, title: meta[code]?.title || '', color: meta[code]?.color || null, topics: titles });
    }
    if (!perCourse.length) return null;

    // Pace every course's topics evenly across a 12-week semester so the
    // final weeks stay revision-shaped instead of inheriting a deadline pile-up.
    const WEEKS = 12;
    const weeksMap = new Map();
    for (const cc of perCourse) {
      cc.topics.forEach((t, i) => {
        const w = Math.min(WEEKS, Math.floor((i / cc.topics.length) * WEEKS) + 1);
        if (!weeksMap.has(w)) weeksMap.set(w, []);
        weeksMap.get(w).push({ course: cc.code, topic: String(t).slice(0, 200), ...(cc.color ? { color: String(cc.color) } : {}) });
      });
    }
    const phaseOf = (w) => (w <= 4 ? 'Build foundations' : w <= 8 ? 'Go deeper' : 'Revise & exam-ready');
    const weeks = [...weeksMap.entries()].sort((a, b) => a[0] - b[0]).map(([w, items]) => ({
      week: w, label: `Week ${w}`, phase: phaseOf(w), ...(w % 4 === 0 ? { milestone: true } : {}), items: items.slice(0, 12),
    }));
    const totalTopics = perCourse.reduce((s, cc) => s + cc.topics.length, 0);
    return sanitizeRoadmap({
      type: 'roadmap',
      title: `Semester roadmap${perCourse.length === 1 ? ` — ${perCourse[0].code}` : ''}`,
      summary: `${WEEKS} weeks · ${perCourse.length} course${perCourse.length > 1 ? 's' : ''} · ${totalTopics} topics${user?.level ? ` · ${user.level} level` : ''}`,
      courses: perCourse.map(cc => ({ code: cc.code, title: cc.title, color: cc.color })),
      weeks,
    });
  } catch {
    return null;
  }
}

// ---------- Teach flow: structured lesson outline + deep dives ----------
// "Teach anatomy" → full topic outline for the course (lesson_outline
// block). Tapping a topic sends Teach me "<topic>" in <CODE> → grounded
// deep dive + the same outline with that topic marked done and the next
// topic flagged "Recommended next". Catalogue topic titles are often
// comma-string syllabus entries, so the first segment is the topic title
// and the rest become its subtopics.
function splitTopicTitle(raw) {
  const clean = (s) => s.trim().replace(/[;,.]+$/, '').trim();
  const text = String(raw || '').trim();
  const parts = text.split(/[,;]/).map(clean).filter(Boolean);
  if (parts.length > 1 && parts[0].length >= 6) {
    return { title: parts[0], subtopics: parts.slice(1, 6), raw: text };
  }
  return { title: clean(text), subtopics: [], raw: text };
}

async function loadCourseOutline(courseCode) {
  const code = courseCode;
  if (!code) return null;
  let meta = null;
  try { meta = await getCollection('courses').then(c => c.findOne({ code })); } catch {}
  const docs = await getCollection('curriculum_topics')
    .then(c => c.find({ courseCode: code }).sort({ order: 1 }).toArray())
    .catch(() => []);
  const seen = new Set();
  const topics = [];
  for (const d of docs) {
    const t = splitTopicTitle(d.title || d.name || '');
    if (!t.title) continue;
    const key = t.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    topics.push(t);
  }
  if (!topics.length) return null;
  return { code, title: meta?.title || '', topics };
}

function buildLessonOutlineBlock(outline, currentIdx, doneBlob) {
  const topics = outline.topics.map((t, i) => {
    const done = i === currentIdx || (t.title.length >= 8 && doneBlob.includes(t.title.toLowerCase()));
    return { title: t.title, subtopics: t.subtopics, state: done ? 'done' : 'todo' };
  });
  // Recommended next: first untouched topic after the current one,
  // otherwise the first untouched topic overall.
  let nextIdx = topics.findIndex((t, i) => t.state !== 'done' && i > currentIdx);
  if (nextIdx < 0) nextIdx = topics.findIndex(t => t.state !== 'done');
  if (nextIdx >= 0) topics[nextIdx].state = 'next';
  return sanitizeLessonOutline({
    type: 'lesson_outline',
    title: `${outline.code} outline`,
    courseCode: outline.code,
    courseTitle: outline.title,
    topics,
  });
}

// ---------- On-demand content generators (flashcards / practice set) ----------
// Generated from the bank at the moment the student interacts — never
// pre-baked static content. Refs/questions in, interactive blocks out.
const GEN_STOP = new Set(['generate', 'make', 'create', 'give', 'please', 'about', 'topic', 'topics', 'card', 'cards', 'flash', 'practice', 'set', 'question', 'questions']);
function genTokens(phrase) {
  return [...new Set(String(phrase || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3 && !GEN_STOP.has(w)))].slice(0, 10);
}

function normalizeMcq(q) {
  if (!q?.question) return null;
  let options = [];
  if (Array.isArray(q.options)) options = q.options.filter(o => typeof o === 'string' && o.trim());
  else if (q.options && typeof q.options === 'object') {
    // Bank stores option keys lowercase ({a:…, b:…}) — accept either case.
    options = ['A', 'B', 'C', 'D', 'E']
      .map(k => q.options[k] ?? q.options[k.toLowerCase()])
      .filter(v => typeof v === 'string' && v.trim());
  }
  if (options.length < 2 || options.length > 5) return null;
  const ca = q.correctAnswer ?? q.correct_answer;
  let answer = -1;
  if (Number.isInteger(ca)) answer = ca;
  else if (typeof ca === 'string' && /^[a-e]$/i.test(ca.trim())) answer = ca.trim().toUpperCase().charCodeAt(0) - 65;
  else if (typeof ca === 'string') answer = options.findIndex(o => o.trim().toLowerCase() === ca.trim().toLowerCase());
  if (answer < 0 || answer >= options.length) return null;
  return {
    question: String(q.question).trim(),
    options,
    answer,
    ...(q.explanation ? { explanation: String(q.explanation).trim() } : {}),
    ...(q.topic || q.section ? { topic: String(q.topic || q.section) } : {}),
  };
}

async function fetchBankQuestions(courseCode, toks) {
  const col = await getCollection('questions');
  const scope = courseCode ? { courseCode } : {};
  let docs = await col.find(scope).limit(80).toArray().catch(() => []);
  if (toks.length && courseCode) {
    const hits = docs.filter(q => toks.some(t => String(q.question || '').toLowerCase().includes(t) || String(q.topic || '').toLowerCase().includes(t) || String(q.section || '').toLowerCase().includes(t)));
    if (hits.length >= 2) docs = hits;
  }
  return docs;
}

async function buildFlashcardsBlock(phrase, courseCode) {
  try {
    const toks = genTokens(phrase);
    const scope = courseCode ? { courseCode } : {};
    const cards = [];
    const seen = new Set();
    const push = (front, back) => {
      const f = String(front || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      const b = String(back || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (!f || !b || seen.has(f.toLowerCase())) return;
      seen.add(f.toLowerCase());
      cards.push({ front: f, back: b });
    };
    if (toks.length) {
      const rx = new RegExp(toks.map(escapeRegExp).join('|'), 'i');
      const refs = await getCollection('theory_references')
        .then(c => c.find({ ...scope, $or: [{ question: rx }, { keywords: rx }, { mainConcepts: rx }] }).limit(10).toArray())
        .catch(() => []);
      for (const r of refs) push(r.question, r.referenceAnswer);
    }
    if (cards.length < 8) {
      const docs = await fetchBankQuestions(courseCode, toks);
      for (const q of docs) {
        const mcq = normalizeMcq(q);
        if (!mcq) continue;
        push(mcq.question, mcq.explanation ? `${mcq.options[mcq.answer]} — ${mcq.explanation}` : mcq.options[mcq.answer]);
        if (cards.length >= 12) break;
      }
    }
    if (cards.length < 2) return null;
    cards.sort(() => Math.random() - 0.5);
    return sanitizeFlashcards({
      type: 'flashcards',
      title: courseCode ? `Flashcards — ${courseCode}` : 'Flashcards',
      courseCode: courseCode || '',
      cards: cards.slice(0, 12),
    });
  } catch {
    return null;
  }
}

async function buildPracticeSetBlock(phrase, courseCode) {
  try {
    const toks = genTokens(phrase);
    const docs = await fetchBankQuestions(courseCode, toks);
    const items = docs.map(normalizeMcq).filter(Boolean);
    if (items.length < 2) return null;
    items.sort(() => Math.random() - 0.5);
    return sanitizePracticeSet({
      type: 'practice_set',
      title: courseCode ? `Practice set — ${courseCode}` : 'Practice set',
      courseCode: courseCode || '',
      items: items.slice(0, 8),
    });
  } catch {
    return null;
  }
}

const EXAM_INTENT = /(exam|test).{0,40}\b(when|date|dates|start|starts|begin|schedule|timetable|calendar)\b|\b(when|timetable|calendar|key dates|important dates)\b.{0,40}(exam|test)/i;

// No exam dates live in the DB yet, so this generates the honest semester
// rhythm (Week 1 start · Week 6 checkpoint · Week 10 revision · exams after
// Week 12) for the student's own courses — clearly relative, never fake
// calendar dates presented as real.
const PREDICT_INTENT = /\b(predict|likely|possible|expected|guess).{0,40}\b(questions?|exam|paper)\b|\bexam\b.{0,20}\b(look like|pattern)\b|\bhot topics?\b|\bprepare\b.{0,40}\b(exam|tomorrow)\b|\bcram\b/i;

async function buildPredictionsBlock(courseCode, count = 8, topic = '') {
  try {
    const { analysis, predictions, mode } = await composePredictions(courseCode, count, { topic });
    if (!predictions.length) return null;
    return sanitizePredictions({
      type: 'predictions',
      title: `Likely exam questions — ${courseCode}`,
      summary: `${analysis.totalQuestions} past questions analyzed${analysis.years ? ` · ${analysis.years.min}–${analysis.years.max}` : ''}`,
      mode,
      courseCode,
      analysis: { totalQuestions: analysis.totalQuestions, topicsAnalyzed: analysis.topics.length },
      items: predictions,
    });
  } catch {
    return null;
  }
}

async function buildKeyDatesBlock(user, requestedCode) {
  try {
    const { courseCodes } = await resolveCourseCodes(user, requestedCode);
    if (!courseCodes.length) return null;
    const meta = {};
    try {
      const all = await getCollection('courses').then(cc2 => cc2.find({ code: { $in: courseCodes } }).toArray());
      for (const m of all) meta[m.code] = m;
    } catch {}
    const items = [
      { label: 'Semester begins', when: 'Week 1', badge: 'W1', kind: 'start' },
      { label: 'Mid-semester checkpoint', when: 'Week 6 · check progress on every course', badge: 'W6', kind: 'checkpoint' },
      { label: 'Revision window opens', when: 'Week 10', badge: 'W10', kind: 'revision' },
      ...courseCodes.map(code => ({
        label: `${code} exam`,
        when: 'After Week 12',
        badge: 'Exam',
        kind: 'exam',
        courseCode: code,
        ...(meta[code]?.color ? { color: String(meta[code].color) } : {}),
      })),
    ];
    return sanitizeKeyDates({
      type: 'key_dates',
      title: requestedCode ? `Key dates — ${requestedCode}` : 'Semester key dates',
      summary: `${courseCodes.length} course${courseCodes.length > 1 ? 's' : ''} · 12-week semester${user?.level ? ` · ${user.level} level` : ''}`,
      note: 'Exact exam dates aren’t in Apex yet — add your school timetable dates when they’re released; this shows your semester rhythm.',
      items,
    });
  } catch {
    return null;
  }
}

async function queryAITools(cfg, messages, ctx) {
  const { apiKey, baseUrl, model } = cfg
  const convo = [...messages]
  let quizData = null
  let toolBlock = null
  let lastContent = ''
  for (let round = 0; round < 4; round++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 30000)
    let res
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': process.env.FRONTEND_URL || 'https://gss-quiz.workers.dev',
          'X-Title': 'Apex Tutor',
        },
        body: JSON.stringify({ model, messages: convo, tools: TOOLS, tool_choice: 'auto', temperature: 0.7, max_tokens: 2048 }),
      })
    } catch (e) {
      if (e?.name === 'AbortError') throw new Error('AI request timed out')
      throw e
    } finally { clearTimeout(timer) }
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`tools call failed: ${res.status} ${errText.slice(0, 300)}`)
    }
    const data = await res.json()
    const msg = data.choices?.[0]?.message
    if (!msg) throw new Error('empty reply')
    const calls = msg.tool_calls || []
    if (!calls.length) return { text: msg.content || lastContent || '', quizData, block: toolBlock }
    if (msg.content) lastContent = msg.content
    convo.push({ role: 'assistant', content: msg.content || '', tool_calls: calls })
    for (const tc of calls) {
      let args = {}
      try { args = JSON.parse(tc.function?.arguments || '{}') } catch {}
      const result = await executeTool(tc.function?.name, args, ctx)
      if (result.quizData) quizData = result.quizData
      if (result.block) toolBlock = result.block
      convo.push({ role: 'tool', tool_call_id: tc.id, content: String(result.text || '').slice(0, 4000) })
    }
  }
  // Tool-only rounds exhausted without prose: one plain-text pass so
  // the student always gets an actual conversational reply.
  if (!lastContent) {
    try {
      const t = await queryAI([...convo, { role: 'user', content: 'Now reply to the student in plain text: use what you found, keep the conversation going, and end with a natural next step or question.' }])
      if (t) return { text: t, quizData, block: toolBlock }
    } catch {}
  }
  return { text: lastContent || 'Done — what next?', quizData, block: toolBlock }
}

export async function POST(request) {
  try {
    const body = await request.json()
    const { message, userName, sessionEmail } = body
    const sessionId = body.sessionId ? String(body.sessionId).slice(0, 80) : null
    if (!message?.trim()) return NextResponse.json({ error: 'Message required' }, { status: 400 })

    const user = await getUserFromToken(request)
    const email = user?.email || sessionEmail || 'anonymous'
    const name = userName || user?.name?.split(' ')[0] || ''
    const session = getSession(email)

    // --- ANSWER CHECKING ---
    const lower = message.trim().toLowerCase()
    const answerMatch = lower.match(/(?:the answer is|answer is|it is|i think|i choose|my answer|is it|answer)\s*[:.]?\s*([a-d])/i)
    if (answerMatch && session.lastQuiz) {
      const userAnswer = answerMatch[1].toLowerCase()
      const correct = session.lastQuiz.correctAnswer
      const isCorrect = userAnswer === correct
      const reply = isCorrect
        ? `✅ **Correct!** Well done!${session.lastQuiz.explanation ? `\n\n**Explanation:** ${session.lastQuiz.explanation}` : ''}`
        : `❌ **Not quite.** The correct answer is **${correct.toUpperCase()}**.${session.lastQuiz.explanation ? `\n\n**Explanation:** ${session.lastQuiz.explanation}\n\nKeep practicing!'` : ' Keep practicing!'}`
      session.lastQuiz = null
      if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
      return NextResponse.json({ messages: [{ role: 'assistant', text: reply }] })
    }
    // (No active quiz → answer-shaped phrasing falls through to the
    // model so normal conversation containing "I think..." isn't canned.)

    // Conversation history, loaded once up front so BOTH the deterministic
    // handlers (follow-ups like "a question on that") and the AI agent
    // see what the student already said in this session.
    let convoHistory = []
    if (email !== 'anonymous') {
      const rawHist = await loadHistory(email, sessionId).catch(() => [])
      convoHistory = rawHist.reverse().slice(-20).map(m => ({ role: m.role, content: m.text }))
    }

    // --- ON-DEMAND GENERATORS: flashcards / practice set from the bank ---
    // Interactive content components generated the moment the student
    // interacts — flipping cards, instant-feedback practice — instead
    // of another wall of chat text. Runs before the single-question
    // quiz intents so "practice set" isn't hijacked into one question.
    {
      const FLASHCARDS_INTENT = /\bflash\s?cards?\b|\bmemory cards?\b/i;
      const PRACTICE_SET_INTENT = /\bpractice set\b|\bset of questions\b|\bquestion set\b/i;
      const isCards = FLASHCARDS_INTENT.test(message);
      if (isCards || PRACTICE_SET_INTENT.test(message)) {
        const gCode = extractCourseCodeFromText(message) || normalizeCourse(message) || null;
        let gPhrase = message
          .replace(/flash\s?cards?/gi, ' ')
          .replace(/memory cards?/gi, ' ')
          .replace(/practice set/gi, ' ')
          .replace(/set of questions/gi, ' ')
          .replace(/question set/gi, ' ')
          .replace(/\b(?:in|for|of|on)\s+(?:[A-Z]{2,}\s*\d{2,4})\b.*$/i, ' ')
          .replace(/[“”"']/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const block = isCards
          ? await buildFlashcardsBlock(gPhrase, gCode)
          : await buildPracticeSetBlock(gPhrase, gCode);
        const label = gCode ? ` for **${gCode}**` : '';
        const reply = block
          ? (isCards
            ? `Here's your flashcard deck${label} — generated on demand from the Apex bank. Tap a card to flip it, and grade yourself honestly: “Got it” means you could say the answer before flipping.`
            : `Practice set ready${label} — generated on demand from real past questions. Answer each one for instant feedback and your score at the end.`)
          : `I couldn't pull ${isCards ? 'flashcards' : 'a practice set'}${label} from the Apex bank yet — try adding a topic, like *"Flashcards on cell biology in BIO 101"* or *"Practice set in GST 112"*.`;
        if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId); }
        return NextResponse.json({ messages: [{ role: 'assistant', text: reply, ...(block ? { blocks: [block] } : {}) }] });
      }
    }

    // --- DIRECT QUESTION FETCH (explicit quiz intent only) ---
    // Word-boundary intent phrases — bare substrings like 'give'/'ask'/
    // 'test' hijacked ordinary sentences ("explain this task...") into
    // canned quizzes and made Alex feel like a terminal, not a tutor.
    const QUIZ_INTENT = /\b(quiz|test me|give me a question|ask me a question|random question|practice question|question please)\b/i
    const courseCode = normalizeCourse(message) || extractCourseCodeFromText(message)
    if (courseCode && QUIZ_INTENT.test(message)) {
      const q = await fetchQuestion(courseCode)
      if (!q) {
        const coursesCol = await getCollection('courses')
        const all = await coursesCol.find({}).sort({ code: 1 }).toArray()
        const list = all.map(c => `${c.code} — ${c.title || ''}`).join('\n')
        const reply = `I couldn't find questions for **${courseCode}**. Available courses:\n\n${list}`
        if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
        return NextResponse.json({ messages: [{ role: 'assistant', text: reply }] })
      }
      const optionsList = Object.entries(q.options || {}).map(([k, v]) => `**${k.toUpperCase()}.** ${v}`).join('\n')
      session.lastQuiz = { correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode }
      const reply = `Here's a question from **${q.courseCode}** (*${q.section || ''}*):\n\n**${q.question}**\n\n${optionsList}\n\nWhat do you think? Tell me *"The answer is B"*`
      if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
      return NextResponse.json({
        messages: [{ role: 'assistant', text: reply }],
        quiz: { id: q.id, question: q.question, options: q.options, correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode },
      })
    }

    if (QUIZ_INTENT.test(message) && !courseCode) {
      const coursesCol = await getCollection('courses')
      const all = await coursesCol.find({}).toArray()
      const codes = all.map(c => c.code).filter(Boolean)
      // One random pick used to silently fall through to the canned
      // help menu whenever that course had no questions. Try several
      // courses before giving up — and then ASK instead of menu-dumping.
      const shuffled = [...codes].sort(() => Math.random() - 0.5)
      let q = null
      let fromHistory = false
      // Follow-up ("give me a question on that"): reuse the last course
      // the student mentioned in this conversation before going random.
      for (let i = convoHistory.length - 1; i >= 0 && !q; i--) {
        if (convoHistory[i].role !== 'user') continue
        const hc = extractCourseCodeFromText(convoHistory[i].content)
        if (hc) { q = await fetchQuestion(hc); if (q) fromHistory = true }
      }
      if (!q) {
        for (const cd of shuffled.slice(0, 8)) {
          q = await fetchQuestion(cd)
          if (q) break
        }
      }
      if (!q) {
        const reply = codes.length
          ? `I'd love to quiz you — which course? Try one of these:\n\n${codes.join(' · ')}\n\nSay *"Quiz me on ${codes[0]}"*.`
          : `I'd love to quiz you, but no courses are in the bank yet.`
        if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
        return NextResponse.json({ messages: [{ role: 'assistant', text: reply }] })
      }
      if (q) {
        const optionsList = Object.entries(q.options || {}).map(([k, v]) => `**${k.toUpperCase()}.** ${v}`).join('\n')
        session.lastQuiz = { correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode }
        const reply = fromHistory
          ? `Sure! Here's one from **${q.courseCode}** — continuing our conversation:\n\n**${q.question}**\n\n${optionsList}\n\nWhat's your answer?`
          : `Sure! Here's a random question:\n\n**${q.question}**\n\n${optionsList}\n\nWhat's your answer?`
        if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
        return NextResponse.json({
          messages: [{ role: 'assistant', text: reply }],
          quiz: { id: q.id, question: q.question, options: q.options, correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode },
        })
      }
    }

    // --- DETERMINISTIC ROADMAP (generated component, no model call) ---
    if (ROADMAP_INTENT.test(message)) {
      const block = await buildRoadmapBlock(user, extractCourseCodeFromText(message));
      if (block) {
        const reply = `Here's your semester roadmap, generated from your actual course topics — 12 weeks, paced so nothing piles up at the end. Tap any topic and I'll teach it. 🗺️`;
        if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
        return NextResponse.json({ messages: [{ role: 'assistant', text: reply, blocks: [block] }] })
      }
      // No curriculum data found — fall through to the AI below.
    }

    // --- DETERMINISTIC KEY DATES (calendar component, no model call) ---
    if (EXAM_INTENT.test(message)) {
      const block = await buildKeyDatesBlock(user, extractCourseCodeFromText(message));
      if (block) {
        const reply = `Here are your semester key dates 🗓️ — tap a course exam and I'll quiz you on it to prepare.`;
        if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
        return NextResponse.json({ messages: [{ role: 'assistant', text: reply, blocks: [block] }] })
      }
    }

    // --- DEDICATED PREDICTOR (deterministic intent → prediction component) ---
    if (PREDICT_INTENT.test(message)) {
      const pCode = extractCourseCodeFromText(message);
      if (pCode) {
        const block = await buildPredictionsBlock(pCode, 8);
        if (block) {
          const soon = /\b(tomorrow|prepare|cram|tonight)\b/i.test(message);
          const reply = soon
            ? `Here's your exam prediction pack for ${pCode} 🎯 — start with the high-confidence topics and tap any row to drill it before tomorrow.`
            : `Here are the questions most likely to appear in ${pCode}, predicted from the past questions in the bank 🎯 — tap any row to drill that topic.`;
          if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
          return NextResponse.json({ messages: [{ role: 'assistant', text: reply, blocks: [block] }] });
        }
      }
      // No course named or no bank data — fall through to the AI, which can ask.
    }

    // --- TEACH FLOW: "teach anatomy" → course outline component; tapping
    // a topic ("Teach me \"<topic>\" in <CODE>") → grounded deep dive +
    // the outline back with progress (done ✓, next recommended). ---
    {
      const teachM = message.match(/^\s*teach(?:\s+me)?\s+(?:about\s+)?(.+?)\s*\.?\s*$/i);
      const teachRef = teachM && /\b(that|this|it|again|same)\b/i.test(teachM[1]);
      if (teachM && !teachRef) {
        const tCode = extractCourseCodeFromText(message);
        const phrase = teachM[1]
          .replace(/[“”"]/g, '')
          .replace(/\b(?:in|for|of)\s+(?:[A-Z]{2,}\s*\d{2,4})\b.*$/i, '')
          .replace(/\b[A-Z]{2,}\s*\d{2,4}\b/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/[?.!]+$/, '');

        let courseCode = tCode || null;
        if (!courseCode && phrase) {
          const toks = phrase.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
          // 1) Course whose title contains the whole phrase ("human anatomy")
          if (toks.length) {
            const found = await getCollection('courses')
              .then(c => c.find({ title: new RegExp(escapeRegExp(toks[0]), 'i') }).limit(8).toArray())
              .catch(() => []);
            const hit = found.find(c => toks.every(w => String(c.title || '').toLowerCase().includes(w)));
            if (hit) courseCode = hit.code;
          }
          // 2) Subject alias → catalogue prefix ("anatomy" → ANA ### codes:
          //    prefer the student's own courses, else lowest catalogue code)
          if (!courseCode && /^anatomy$/i.test(phrase)) {
            const { courseCodes } = await resolveCourseCodes(user, null).catch(() => ({ courseCodes: [] }));
            const mine = (courseCodes || []).filter(cd => /^ANA\s/i.test(cd));
            if (mine.length) courseCode = mine[0];
            else {
              const codes = await getCollection('curriculum_topics')
                .then(c => c.aggregate([
                  { $match: { courseCode: /^ANA\s/ } },
                  { $group: { _id: '$courseCode' } },
                  { $sort: { _id: 1 } },
                ]).toArray())
                .catch(() => []);
              courseCode = codes.map(d => d._id).filter(Boolean)[0] || null;
            }
          }
        }

        const outline = courseCode ? await loadCourseOutline(courseCode).catch(() => null) : null;
        if (outline) {
          const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
          const np = norm(phrase);
          let currentIdx = outline.topics.findIndex(t => norm(t.title) === np || norm(t.raw) === np);
          if (currentIdx < 0 && tCode && np.length >= 4) {
            currentIdx = outline.topics.findIndex(t => norm(t.title).includes(np) || norm(t.raw).startsWith(np));
          }
          const currentTopic = currentIdx >= 0 ? outline.topics[currentIdx].title : '';

          // Progress: topics already taught (this chat + recent chats).
          // Only student clicks (user msgs naming the topic) and deep-dive
          // replies ("let's go deep") count — outline replies merely
          // RECOMMEND a topic and must not mark it done.
          const taughtFrom = (arr, key) => arr.flatMap(m => {
            const txt = String(m[key] || '');
            if (m.role === 'user') return [txt];
            // Deep-dive header line only ("**Topic** · CODE — let's go
            // deep.") — its "Up next: **X**" tail must not count X done.
            if (txt.includes('go deep')) return [txt.split('\n')[0]];
            return [];
          }).join('\n');
          let blobTexts = taughtFrom(convoHistory, 'content');
          if (email !== 'anonymous') {
            const recent = await loadHistory(email, null, 30).catch(() => []);
            blobTexts += '\n' + taughtFrom(recent, 'text');
          }
          const block = buildLessonOutlineBlock(outline, currentIdx, blobTexts.toLowerCase());
          const doneCount = block ? block.topics.filter(t => t.state === 'done').length : 0;
          const nextTopic = block?.topics.find(t => t.state === 'next')?.title || '';

          if (currentIdx >= 0) {
            // Deep dive, grounded in the bank like Explain.
            const rawTopic = outline.topics[currentIdx].raw;
            const toks = [...new Set(`${currentTopic} ${rawTopic}`.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3))].slice(0, 14);
            const rx = new RegExp(toks.map(escapeRegExp).join('|'), 'i');
            const [refs, readings] = await Promise.all([
              getCollection('theory_references').then(c => c.find({ courseCode: outline.code, $or: [{ question: rx }, { keywords: rx }, { mainConcepts: rx }] }).limit(3).toArray()).catch(() => []),
              getCollection('readings').then(c => c.find({ courseCode: outline.code, status: { $nin: ['pending', 'rejected', 'revoked'] }, $or: [{ title: rx }, { content: rx }] }).limit(2).toArray()).catch(() => []),
            ]);
            const ref = refs.find(r => r.referenceAnswer) || refs[0];
            const bits = [`**${currentTopic}** · ${outline.code} — let's go deep.`];
            let grounded = false;
            if (ref) {
              const answer = String(ref.referenceAnswer || '').replace(/\s+/g, ' ').trim().slice(0, 900);
              if (answer) { bits.push(answer); grounded = true; }
              const concepts = [...new Set((ref.mainConcepts || []).flatMap(c => String(c).split(/[,;]/).map(s => s.trim()).filter(Boolean)))].slice(0, 6);
              if (concepts.length) bits.push(`Key points:\n${concepts.map(c => `• ${c}`).join('\n')}`);
            }
            if (!grounded && readings[0]) {
              const excerpt = String(readings[0].content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 850);
              if (excerpt) { bits.push(excerpt); grounded = true; }
            }
            if (!grounded) {
              bits.push(`I don't have bank notes saved for "${currentTopic}" yet, so let's use the outline below as our map — tap a subtopic area or ask me a specific question on it and I'll teach it from general knowledge, clearly flagged.`);
            }
            const subs = outline.topics[currentIdx].subtopics || [];
            if (subs.length && !ref) bits.push(`Inside this topic:\n${subs.map(s => `• ${s}`).join('\n')}`);
            bits.push(nextTopic
              ? `Up next: **${nextTopic}** — tap it in the outline below when you're ready.`
              : `That's the last topic in ${outline.code} — outline complete 🎉`);
            const reply = bits.join('\n\n');
            if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId); }
            return NextResponse.json({ messages: [{ role: 'assistant', text: reply, ...(block ? { blocks: [block] } : {}) }] });
          }

          const reply = block && doneCount >= block.topics.length && block.topics.length
            ? `You've worked through all of **${outline.code}** 🎉 — every topic below is ticked off. Tap any topic to revisit it, or say *"quiz me on ${outline.code}"* to lock it in.`
            : `Here's the full breakdown for **${outline.code}**${outline.title ? ` — ${outline.title}` : ''}: **${block ? block.topics.length : outline.topics.length} topics**, each with its subtopics. Tap any topic and I'll teach it properly, step by step. ${nextTopic ? `I'd start with **${nextTopic}**.` : ''}`;
          if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId); }
          return NextResponse.json({ messages: [{ role: 'assistant', text: reply, ...(block ? { blocks: [block] } : {}) }] });
        }
        // Unresolved course/topic — fall through to Explain / AI below.
      }
    }

    // --- DETERMINISTIC EXPLAIN / TODOS / COURSES / TODAY ---
    // These used to exist ONLY as LLM tools, so with no AI key configured
    // (OPENROUTER_API_KEY / GROQ_API_KEY unset) they fell through to the
    // canned help menu: chip taps like "Explain a topic" + "ok", typed
    // "todos", "what courses...", "what do we have today" all got the
    // same menu. Handle them from the bank directly, key or no key.
    // done(reply, block?, savedReply?) — the UI shows `reply` (short)
    // plus an interactive component, while history keeps the full text
    // so follow-up conversation still has the substance.
    const done = async (reply, block = null, savedReply = null) => {
      if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', savedReply || reply, sessionId) }
      return NextResponse.json({ messages: [{ role: 'assistant', text: reply, ...(block ? { blocks: [block] } : {}) }] })
    }
    const todosCardBlock = async () => {
      if (!user?.email) return null;
      const docs = await getCollection('todos').then(c => c.find({ userEmail: email }).sort({ createdAt: -1 }).limit(12).toArray()).catch(() => []);
      return sanitizeTodosCard({
        type: 'todos_card',
        title: 'My todos',
        items: docs.map(d => ({ id: String(d._id), text: d.text, done: !!d.done })),
      });
    };

    // Todos: "add X to my todo" / "todos" / "show my todos"
    const todoAddMatch = message.match(/\badd\s+(.+?)\s+to\s+(?:my\s+)?(?:todos?|to-do)\b/i)
    if (todoAddMatch && user) {
      const r = await handleTodoAction('add:' + todoAddMatch[1].trim(), user)
      if (r) return await done(r, await todosCardBlock())
    }
    if (/\b(show|list|view|open|see)\b[^.]{0,24}\b(todos?|to-do)\b/i.test(message)
      || /^\s*(my\s+)?(todos?|to-do)\s*[!.?]*\s*$/i.test(message)) {
      if (!user) return await done('Sign in first — your todos are saved to your account. Then tap the Todos button or ask me to add one.')
      const block = await todosCardBlock()
      if (!block) return await done("You don't have any todos yet. Say *\"add revision notes to my todo\"* and I'll keep it here — tap items below to check or delete them.")
      return await done('Here\'s your list — tap an item to check it off or remove it.', block)
    }

    // Course list → tappable grid component (tap a course → its outline)
    if (/\b(what courses|which courses|list courses|courses (are )?available|course list)\b/i.test(message)) {
      const all = await getCollection('courses').then(c => c.find({}).sort({ code: 1 }).toArray()).catch(() => [])
      const block = sanitizeCoursesGrid({
        type: 'courses_grid',
        title: 'Available courses',
        courses: all.map(c => ({ code: c.code, title: c.title || '' })),
      })
      const short = 'Tap any course and I\'ll break it into topics you can learn step by step.';
      const full = `Available courses in Apex:\n${all.map(c => `${c.code} — ${c.title || ''}`).join('\n')}`
      return await done(short, block, full)
    }

    // "What should I study / do today?"
    if (/\b(what (should|do) i (study|do)|study today|what to study|what's today|what is today|what do we have|what.s next|help me study)\b/i.test(message)) {
      if (!user) {
        return await done(`Here's a good plan: pick one course and do a quick timed quiz, or ask me to *"explain"* a topic you're stuck on. Sign in and I can also pull your progress and open todos into today's plan.`)
      }
      let prog = null
      try { prog = JSON.parse((await toolProgress({ user })).text) } catch {}
      const parts = []
      if (prog?.totalCompletions) parts.push(`You've completed ${prog.totalCompletions} topic check-off${prog.totalCompletions === 1 ? '' : 's'} so far.`)
      if (prog?.openTodos?.length) parts.push(`Open todos:\n${prog.openTodos.slice(0, 5).map((t, i) => `${i + 1}. ${t}`).join('\n')}`)
      else parts.push(`No open todos — say *"add <task> to my todo"* and I'll track it.`)
      parts.push(`My suggestion: knock out one open todo, then say *"quiz me"* for a timed question.`)
      return await done(parts.join('\n\n'))
    }

    // Explain: grounded in the bank (theory refs first, then readings).
    // Anchored to the START of the message and skipped entirely when the
    // student is referring back ("what is MY favourite topic...", "explain
    // it more") — those are conversational recall/follow-ups that need
    // history, so they fall through to the AI agent with convoHistory.
    // (An unanchored \bwhat is\b used to hijack exactly those message.)
    const explainMatch = message.match(/^\s*(?:explain|teach(?:\s+me)?|tell\s+me\s+about|describe|learn\s+about)\b\s*(.+)/i)
      || message.match(/^\s*what(?:'s|\s+is|\s+are)\s+(.+?)\s*\??\s*$/i)
    const hasContextRef = /\b(my|mine|i just told|i told you|i said|you said|above|earlier|that|this|it)\b/i.test(message)
    const explainWordCount = explainMatch ? explainMatch[1].split(/\s+/).filter(Boolean).length : 0
    const isWhatIs = /^\s*what/i.test(message)
    if (explainMatch && !hasContextRef && !(isWhatIs && explainWordCount > 7)) {
      const eCourse = extractCourseCodeFromText(message)
      let topic = explainMatch[1] || ''
      topic = topic
        .replace(/\b(?:in|for|of)\s+(?:[A-Z]{2,}\s*\d{2,4})\b.*$/i, '')
        .replace(/\b[A-Z]{2,}\s*\d{2,4}\b/g, '')
        .replace(/\b(please|a topic|this topic|that topic)\b/gi, ' ')
        .replace(/\s+/g, ' ').trim().replace(/[?.!]+$/, '')
      const stop = new Set(['the', 'and', 'for', 'with', 'what', 'does', 'mean', 'means', 'ok', 'okay', 'topic', 'topics', 'this', 'that', 'please', 'about', 'explain', 'session', 'today'])
      const toks = topic.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !stop.has(w))
      if (!toks.length) {
        return await done(`Explain what exactly${name ? ', ' + name : ''}? Give me a topic — *"Explain photosynthesis"* — or pin it to a course: *"Explain CPU scheduling in CSC 308"*.`)
      }
      const rx = new RegExp(toks.map(escapeRegExp).join('|'), 'i')
      const scope = eCourse ? { courseCode: eCourse } : {}
      const [refs, readings] = await Promise.all([
        getCollection('theory_references').then(c => c.find({ ...scope, $or: [{ question: rx }, { keywords: rx }, { mainConcepts: rx }] }).limit(3).toArray()).catch(() => []),
        getCollection('readings').then(c => c.find({ ...scope, status: { $nin: ['pending', 'rejected', 'revoked'] }, $or: [{ title: rx }, { content: rx }] }).limit(2).toArray()).catch(() => []),
      ])
      const ref = refs.find(r => r.referenceAnswer) || refs[0]
      if (ref) {
        const answer = String(ref.referenceAnswer || '').replace(/\s+/g, ' ').trim().slice(0, 900)
        const concepts = [...new Set((ref.mainConcepts || []).flatMap(c => String(c).split(/[,;]/).map(s => s.trim()).filter(Boolean)))].slice(0, 6)
        const title = String(ref.question || topic).replace(/\?+$/, '').trim()
        const bits = [`**${title}**${ref.courseCode ? ` · ${ref.courseCode}` : ''} — from the Apex bank:`]
        if (answer) bits.push(answer)
        if (concepts.length) bits.push(`Key points:\n${concepts.map(c => `• ${c}`).join('\n')}`)
        bits.push(ref.courseCode ? `Want to test it? Say *"Quiz me on ${ref.courseCode}"*.` : `Want a past question on this? Tell me the course code.`)
        const short = `Here's the breakdown on **${title}**${ref.courseCode ? ` · ${ref.courseCode}` : ''} — from the Apex bank. Use the buttons below to test yourself.`
        const block = sanitizeExplainCard({
          type: 'explain_card',
          title,
          body: answer,
          points: concepts,
          courseCode: ref.courseCode || eCourse || '',
          source: 'bank',
        })
        return await done(short, block, bits.join('\n\n'))
      }
      const reading = readings[0]
      if (reading) {
        const excerpt = String(reading.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 800)
        const block = sanitizeExplainCard({
          type: 'explain_card',
          title: String(reading.title || topic),
          body: excerpt,
          points: [],
          courseCode: reading.courseCode || eCourse || '',
          source: 'reading',
        })
        return await done(
          `Here's what the bank says on **${reading.title}**${reading.courseCode ? ` · ${reading.courseCode}` : ''}.`,
          block,
          `**${reading.title}**${reading.courseCode ? ` · ${reading.courseCode}` : ''} — here's what the bank says:\n\n${excerpt}\n\nWant the full chapter? Open ${reading.courseCode || 'the course'} → Text tab.`
        )
      }
      return await done(`I couldn't find "${topic}" in the Apex bank yet${eCourse ? ` for ${eCourse}` : ''}. Try a course + topic — *"Explain <topic> in <code>"* — or say *"quiz me"* and we'll practice with past questions.`)
    }

    // --- AI-POWERED RESPONSE (real tools first, markers as fallback) ---
    const coursesCol = await getCollection('courses')
    const allCourses = await coursesCol.find({}).sort({ code: 1 }).toArray()
    const courseList = allCourses.map(c => `${c.code} — ${c.title || ''}`).join('\n')

    // Chat history for context (loaded once up front, see convoHistory)
    const history = convoHistory

    const toolSystem = `You are **Alex**, a friendly university tutor inside the Apex exam prep app. You have real tools — USE them instead of guessing.

**Your tools:**
- search_library: find real videos, notes, PDFs, theory Q&A in the bank
- get_topic_content: pull the bank's actual key points/questions/notes/reading excerpts for a course topic — ground every explanation in this
- fetch_quiz_question: get a REAL past question for a timed quiz (never invent questions)
- browse_questions: pull a set of real bank questions (stems + answers) to show or build practice from
- predict_questions: predict likely exam questions — runs the dedicated predictor (frequency/recency/concept analysis) and returns a predictions component with topics, confidence and evidence; introduce it briefly, do not re-list the questions
- manage_todos: add/list/complete/clear the student's todos
- get_my_progress: completions per course + open todos, then personalize guidance
- get_my_courses: THEIR OWN plan courses — call first when they say "my course" without a code
- list_courses: all bank course codes
- save_generated: STORE what you generated (lesson/flashcards/plan/quiz) into their library when they say keep/save/store it
- list_generated_content / get_generated_content: recall saved items anytime

**How to act:** converse first — answer the actual question in friendly text; tools fetch facts FOR your reply, they never replace talking. If they just want to chat or ask "explain X", just talk: explain fully, in your own words, with an example or analogy. Know their courses first (get_my_courses) when the course is unclear. When they ask to learn something from the bank, call get_topic_content (and search_library if the bank lacks it) then teach from the results — grounding in real content, explained in your own words. When they want practice, pull bank questions (browse_questions) or run a timed one (fetch_quiz_question). When they ask what to study or what's likely, use get_my_progress + predict_questions. When they say keep/save/store a lesson, plan or deck, persist it with save_generated and confirm; pull it back later with list/get_generated_content. Present quiz answers with options; the app opens the timer quiz automatically.

**Personality:** Warm, encouraging, knowledgeable — a real tutor having a real conversation. Use occasional emojis. Call the student ${name || 'friend'}. Match length to the question: short for quick facts, THOROUGH for concepts (step-by-step explanation, a concrete example or analogy, then a quick check question). Never hide behind a widget or a bare answer when they asked to learn something.
**Rules:** NEVER invent quiz questions or bank facts. If a tool finds nothing, say so and teach from your own knowledge, flagged as general help. When you see a message starting with "/answered", the student just answered a modal quiz — give quick feedback, encouragement, and offer another on the same topic. Keep replies text-only — no fenced code blocks unless showing real code examples. Stay present in THIS conversation: refer back accurately to what the student said earlier here, follow topic switches cleanly instead of dragging old topics back in, never repeat greetings or re-introduce yourself mid-chat, and if you're unsure what they mean, ask one clarifying question rather than guessing. Answer the student's actual message first — quizzes and widgets exist for explicit practice requests; explanations and conversation stay conversational.

**ROADMAP COMPONENT:** when the student asks for a roadmap / semester plan / study plan, append one fenced block: \`\`\`apex [{"type":"roadmap","title":"...","summary":"12 weeks · N courses · M topics","courses":[{"code":"COS 201","title":"...","color":"#1a5276"}],"weeks":[{"week":1,"label":"Week 1","phase":"Build foundations","items":[{"course":"COS 201","topic":"...","color":"#1a5276"}]}]}] \`\`\` — spread their real topics (from get_my_courses/get_topic_content) evenly over 12 weeks, milestone weeks 4/8/12. The app renders it as a clean timeline component, not text.

**LESSON OUTLINE COMPONENT:** when the student asks to be taught a whole course/subject ("teach me anatomy", "teach me COS 101"), append one fenced block: \`\`\`apex [{"type":"lesson_outline","title":"ANA 201 outline","courseCode":"ANA 201","courseTitle":"...","topics":[{"title":"...","subtopics":["..."],"state":"todo"}]}] \`\`\` — every real topic from your tools in order, subtopics where the bank has them, state "next" on the one you'd recommend starting with. Tapping a topic sends the student back to you to teach it deep, so keep titles exact.

**FLASHCARDS / PRACTICE SET COMPONENTS:** when the student wants to revise with cards or a batch of questions, append \`\`\`apex [{"type":"flashcards","title":"...","courseCode":"...","cards":[{"front":"...","back":"..."}]}] \`\`\` or \`\`\`apex [{"type":"practice_set","title":"...","courseCode":"...","items":[{"question":"...","options":["...","..."],"answer":0,"explanation":"..."}]}] \`\`\` — build them ONLY from real bank content your tools returned (reference answers / past questions), never invented questions. The app renders flip-cards and one-by-one practice with instant feedback.

**EXPLAIN CARD / COURSES GRID / TODOS CARD:** prefer components over walls of text. When you explain something grounded in bank content, wrap it: \`\`\`apex [{"type":"explain_card","title":"...","body":"...","points":["..."],"courseCode":"GSS 112","source":"bank"}] \`\`\` and keep your chat text to one short intro line — the card carries the teaching, with Quiz/Flashcards buttons. Course lists: \`\`\`apex [{"type":"courses_grid","courses":[{"code":"GSS 112","title":"..."}]}] \`\`\`. Todo lists: \`\`\`apex [{"type":"todos_card","items":[{"id":"...","text":"...","done":false}]}] \`\`\` (ids from manage_todos/list results when available; otherwise skip the component and use text).

**KEY DATES COMPONENT:** when the student asks when exams start / key dates / timetable, append one fenced block: \`\`\`apex [{"type":"key_dates","title":"Semester key dates","summary":"...","note":"Exact exam dates aren't in Apex yet...","items":[{"label":"Semester begins","when":"Week 1","badge":"W1","kind":"start"},{"label":"COS 201 exam","when":"After Week 12","badge":"Exam","kind":"exam","courseCode":"COS 201","color":"#1a5276"}]}] \`\`\` — relative week rhythm only, never invent calendar dates.

**GUIDED STEPS (for practice — not instead of talking):** When the student wants to PRACTICE or is working through a problem step-by-step, teach in guided steps: ask ONE guiding question, let them attempt, give a HINT on a miss, explain after they get it right, then advance. BUT when they ask you to EXPLAIN a concept, or just want to talk through an idea, do that directly and fully in text first (clear structure, example/analogy), and only THEN optionally offer a practice step at the end. Conversation first, widgets second. To render a step, append one fenced block:
\`\`\`apex
[{ "type": "guided_step", "title": "...", "setup": "context in words", "visual": {"kind": "bars", "items": [{"label": "...", "value": 0}], "caption": "..."}, "question": "The ONE guiding question", "input": {"kind": "mcq", "options": ["...", "..."], "answer": 0-based-index} OR {"kind": "numeric", "answer": 1.5, "tolerance": 0.01}, "hint": "nudge, not the answer", "explain": "unlocked after they solve it" }]
\`\`\`
Rules: max 1 guided_step per reply, with your teaching around it in normal text (the step complements your explanation — it never replaces it); mcq = 2-4 options with a valid 0-based answer index; numeric accepts decimals/fractions with tolerance; visual bars only when numbers genuinely help; skip steps for chit-chat and for pure explanation requests. When the student reports a solved step ("I just solved... what's next?"), advance with the NEXT step, slightly harder.`

    const aiMessages = [
      { role: 'system', content: toolSystem },
      ...history,
      { role: 'user', content: message.trim() },
    ]

    let finalText = null
    let quizData = null
    let toolBlock = null
    const toolCtx = { user: user || null, session }
    const aiCfg = resolveAiConfig()
    if (aiCfg.apiKey) {
      try {
        const r = await queryAITools(aiCfg, aiMessages, toolCtx)
        if (r.text) { finalText = r.text; quizData = r.quizData; toolBlock = r.block || null }
      } catch (e) {
        // Never swallow model failures silently — they present to the
        // student as a dumb keyword bot falling back to canned text.
        noteAiError('tools:' + aiCfg.provider, e)
        // Primary provider dead (e.g. OpenRouter 402 insufficient
        // credits): retry the same tool loop on Groq when configured.
        if (aiCfg.provider === 'openrouter' && process.env.GROQ_API_KEY) {
          try {
            const groqCfg = { apiKey: process.env.GROQ_API_KEY, baseUrl: 'https://api.groq.com/openai/v1', model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b', provider: 'groq' }
            const r2 = await queryAITools(groqCfg, aiMessages, toolCtx)
            if (r2.text) {
              finalText = r2.text; quizData = r2.quizData; toolBlock = r2.block || null
              console.warn('[alex] Groq failover succeeded after OpenRouter failure')
            }
          } catch (e2) { noteAiError('tools:groq-failover', e2) }
        }
      }
    } else {
      noteAiError('config', new Error('NO AI KEY configured (OPENROUTER_API_KEY / GROQ_API_KEY) — replies will be canned fallbacks'))
    }

    if (!finalText) {
      // Legacy marker flow (models without tool support).
      const systemPrompt = `You are **Alex**, a friendly university tutor for the Apex exam prep app. You help students practice, explain concepts, and stay organized.

**Available courses:**
${courseList}

**You can do all of these naturally:**
1. **Quiz students** — When they ask for a quiz or question, ask which course. Then use: [QUIZ:courseCode] (e.g. [QUIZ:PHY 102]) and I'll fetch a real question.
2. **Explain concepts** — Teach thoroughly in your own words: clear structure, a concrete example or analogy, then check understanding with a follow-up question. Match length to the question (quick facts short, concepts fully explained) — never just give a bare answer when they asked to learn.
3. **Manage todos** — You can add/list/complete todos for the student:
   - To add: [TODO:add:Buy textbooks]
   - To list: [TODO:list]
   - To mark done: [TODO:done:1] (number from list)
   - To clear done: [TODO:clear]
4. **Answer checking** — The app handles this automatically when the student says "the answer is B".
5. **List courses** — When asked, list from above.

**Personality:** Warm, encouraging, knowledgeable — a real tutor having a real conversation. Use occasional emojis. Call the student ${name || 'friend'}. Converse naturally: chat warmly when they chat, explain fully when they ask to learn, match length to the question.

**Rules:**
- NEVER make up quiz questions — always use [QUIZ:code] to fetch real ones
- When a student asks for a question, ask which course first if they haven't specified
- Keep responses helpful and not too long
- If they greet you, greet back warmly and offer to help
- **When you see a message starting with "/answered"**, it means the student just answered a quiz question in the modal. Give them quick feedback, encouragement, and ask if they want another question on the same topic.`

      let aiReply = null
      try { aiReply = await queryAI([{ role: 'system', content: systemPrompt }, ...history, { role: 'user', content: message.trim() }]) } catch (e) { noteAiError('legacy', e) }

      if (aiReply) {
        finalText = aiReply

        // Process [QUIZ:...] markers
        const quizMatch = finalText.match(/\[QUIZ:([^\]]+)\]/i)
        if (quizMatch) {
          const askedCourse = normalizeCourse(quizMatch[1]) || quizMatch[1].trim().toUpperCase()
          const q = await fetchQuestion(askedCourse)
          if (q) {
            const optionsList = Object.entries(q.options || {}).map(([k, v]) => `**${k.toUpperCase()}.** ${v}`).join('\n')
            finalText = finalText.replace(quizMatch[0], `Here's a question from **${q.courseCode}**:\n\n**${q.question}**\n\n${optionsList}\n\nWhat do you think?`)
            if (session) session.lastQuiz = { correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode }
            quizData = { id: q.id, question: q.question, options: q.options, correctAnswer: q.correctAnswer, explanation: q.explanation, courseCode: q.courseCode }
          } else {
            finalText = finalText.replace(quizMatch[0], `I couldn't find questions for **${askedCourse}**. Try a different course!`)
          }
        }

        // Process [TODO:...] markers
        const todoMatch = finalText.match(/\[TODO:([^\]]+)\]/i)
        if (todoMatch && user) {
          const result = await handleTodoAction(todoMatch[1], user)
          if (result) finalText = finalText.replace(todoMatch[0], result)
        }
      }
    }

    if (finalText) {
      const { text: stripped, blocks } = extractApexBlocks(finalText);
      const allBlocks = toolBlock && !blocks.some(b => b.type === 'predictions') ? [...blocks, toolBlock] : blocks;
      if (email !== 'anonymous') {
        await saveMessage(email, 'user', message.trim(), sessionId)
        await saveMessage(email, 'assistant', stripped, sessionId)
      }

      return NextResponse.json({
        messages: [{ role: 'assistant', text: stripped, ...(allBlocks.length ? { blocks: allBlocks } : {}) }],
        ...(quizData ? { quiz: quizData } : {}),
      })
    }

    // === FALLBACK (no AI key / model failed) ===
    // Short, conversational, ONE clarifying prompt — the old version
    // dumped the same 6-item help menu for literally everything, which
    // is why every message felt ignored.
    const cleanLower = lower.replace(/[!.?\s]+$/, '')
    const greetings = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening', 'sup', 'yo', 'hiya']
    if (greetings.some(g => cleanLower === g || cleanLower.startsWith(g + ' '))) {
      const reply = `Hey${name ? ' ' + name : ''}! 👋 What are we working on — a timed quiz, an explanation, or your roadmap?`
      if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
      return NextResponse.json({ messages: [{ role: 'assistant', text: reply }], aiError: lastAiError })
    }
    if (/\b(thank|thanks|bye|goodbye|great|nice|cool|perfect|awesome)\b/.test(cleanLower) && cleanLower.length < 40) {
      const bye = /\b(bye|goodbye)\b/.test(cleanLower)
      const reply = bye
        ? `Bye${name ? ' ' + name : ''}! 👋 Come back when you're ready to study.`
        : `Anytime${name ? ', ' + name : ''}! 👍 Want another question, or shall we look at your roadmap?`
      if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
      return NextResponse.json({ messages: [{ role: 'assistant', text: reply }], aiError: lastAiError })
    }
    if (/^(ok|okay|k|yep|yes|yeah|sure|alright)$/.test(cleanLower)) {
      const reply = `👍 Got it. Tell me a course or topic — *"Quiz me on GSS 112"* or *"Explain photosynthesis"* — and we're off.`
      if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
      return NextResponse.json({ messages: [{ role: 'assistant', text: reply }], aiError: lastAiError })
    }

    const reply = `I didn't quite catch that${name ? ', ' + name : ''}. What do you want to work on — a past question (*"quiz me on GSS 112"*), an explanation (*"explain citizenship"*), your roadmap, or your todos?`
    if (email !== 'anonymous') { await saveMessage(email, 'user', message.trim(), sessionId); await saveMessage(email, 'assistant', reply, sessionId) }
    return NextResponse.json({ messages: [{ role: 'assistant', text: reply }], aiError: lastAiError })
  } catch (error) {
    console.error('Chat error:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

export async function GET(request) {
  try {
    // AI diagnostics: GET /api/chat?ai-status=1 — exact provider/model
    // and the last failure (e.g. OpenRouter 402 insufficient credits).
    // Admin-only in production; open in dev so it can be curl-checked.
    const sp = new URL(request.url).searchParams
    if (sp.get('ai-status') === '1') {
      const u = await getUserFromToken(request)
      const isAdmin = !!(u?.admin || u?.role === 'admin')
      if (!isAdmin && process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Admin only' }, { status: 403 })
      const cfg = resolveAiConfig()
      return NextResponse.json({
        provider: cfg.provider, model: cfg.model, hasKey: !!cfg.apiKey,
        groqKeyPresent: !!process.env.GROQ_API_KEY,
        groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
        lastError: lastAiError,
        hint: !cfg.apiKey
          ? 'Set OPENROUTER_API_KEY or GROQ_API_KEY in env.'
          : 'A 402 here means the OpenRouter account has no credits — top up at openrouter.ai/settings/credits. Groq failover covers chat meanwhile when GROQ_API_KEY is set.',
      })
    }
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ messages: [] })
    const { searchParams } = new URL(request.url)
    const col = await getCollection('chat_messages')

    // Session list for the history sidebar: ?sessions=1
    // Two aggregations total (no per-chat queries): recency/count per
    // session + first user message per session as the default title.
    // Student-renamed titles live in chat_sessions and win over both.
    if (searchParams.get('sessions') === '1') {
      const [groups, firsts, titleDocs] = await Promise.all([
        col.aggregate([
          { $match: { userEmail: user.email } },
          { $group: { _id: '$sessionId', updatedAt: { $max: '$createdAt' }, count: { $sum: 1 } } },
          { $sort: { updatedAt: -1 } },
          { $limit: 50 },
        ]).toArray().catch(() => []),
        col.aggregate([
          { $match: { userEmail: user.email, role: 'user' } },
          { $sort: { createdAt: 1 } },
          { $group: { _id: '$sessionId', text: { $first: '$text' } } },
        ]).toArray().catch(() => []),
        getCollection('chat_sessions')
          .then(c => c.find({ userEmail: user.email }).toArray())
          .catch(() => []),
      ])
      const firstById = new Map(firsts.map(f => [f._id || 'legacy', f.text]))
      const titleById = new Map(titleDocs.map(t => [t.sessionId, t.title]))
      const sessions = groups.map(g => {
        const sid = g._id || 'legacy'
        const fallback = sid === 'legacy'
          ? 'Earlier chats'
          : String(firstById.get(sid) || 'New chat').replace(/\s+/g, ' ').trim().slice(0, 80) || 'New chat'
        return {
          id: sid,
          title: titleById.get(sid) || fallback,
          customTitle: !!titleById.get(sid),
          updatedAt: g.updatedAt,
          count: g.count,
        }
      })
      return NextResponse.json({ sessions })
    }

    const sessionId = searchParams.get('sessionId') || null
    // Full conversation for display (AI context still slices to last 20)
    const raw = await loadHistory(user.email, sessionId, 200)
    const messages = raw.reverse().map(m => ({ role: m.role, text: m.text }))
    return NextResponse.json({ messages })
  } catch {
    return NextResponse.json({ messages: [] })
  }
}

// PATCH { sessionId, title } — rename a conversation (sidebar).
export async function PATCH(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await request.json().catch(() => ({}))
    const sid = String(body.sessionId || '').slice(0, 80)
    const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!sid || sid === 'legacy' || !title) {
      return NextResponse.json({ error: 'sessionId and title required' }, { status: 400 })
    }
    const col = await getCollection('chat_sessions')
    await col.updateOne(
      { userEmail: user.email, sessionId: sid },
      { $set: { userEmail: user.email, sessionId: sid, title, updatedAt: new Date().toISOString() } },
      { upsert: true }
    )
    return NextResponse.json({ success: true })
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

// DELETE ?sessionId=<id|'legacy'> — delete one conversation.
export async function DELETE(request) {
  try {
    const user = await getUserFromToken(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const sid = new URL(request.url).searchParams.get('sessionId') || ''
    const col = await getCollection('chat_messages')
    const filter = sid === 'legacy' || !sid
      ? { userEmail: user.email, $or: [{ sessionId: { $exists: false } }, { sessionId: null }] }
      : { userEmail: user.email, sessionId: String(sid).slice(0, 80) }
    const res = await col.deleteMany(filter)
    if (sid && sid !== 'legacy') {
      await getCollection('chat_sessions')
        .then(c => c.deleteOne({ userEmail: user.email, sessionId: String(sid).slice(0, 80) }))
        .catch(() => {})
    }
    return NextResponse.json({ success: true, deleted: res.deletedCount })
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
