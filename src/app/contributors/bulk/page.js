'use client'

// Bulk upload: paste a whole past paper as text, the server structures it
// (see /api/contribute/bulk-parse), then every question lands here editable
// (type, options, correct answer, explanation) before submitting for review.
// One job, one screen at a time: paste → review → done.

import { Suspense, useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft, ArrowRight, CheckCircle2, Layers, Loader2, Plus, Trash2,
} from 'lucide-react'
import { getUser, getToken, setUser } from '@/lib/auth'
import { colorFor } from '@/lib/plan-colors'
import AutoTextarea from '@/components/AutoTextarea'

const LETTERS = ['a', 'b', 'c', 'd']

// Localhost-only: when the AI bulk-parse endpoint can't respond (no
// OPENROUTER_API_KEY locally), fake a structured response so the preview
// flow can be exercised end-to-end. Never active in production builds.
const IS_DEV = process.env.NODE_ENV === 'development'

function authHeaders() {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}` } : {}
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(opts.headers || {}) },
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
  return d
}

// Readable text color on a course color (white on deep hues, near-black on amber).
function onColor(hex) {
  const n = parseInt(String(hex).slice(1), 16)
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.62 ? '#191613' : '#ffffff'
}

const labelCls = 'mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground'
const inputCls = 'w-full rounded-full border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const areaCls = 'w-full resize-none rounded-2xl border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'

function toClientItem(q, i) {
  const options = q.options
    ? LETTERS.map(l => q.options[l] || '')
    : ['', '', '', '']
  return {
    id: `${Date.now()}-${i}`,
    questionType: q.questionType === 'fib' ? 'fib' : 'sba',
    question: q.question || '',
    options,
    correctIdx: q.correctAnswer ? LETTERS.indexOf(String(q.correctAnswer).toLowerCase().slice(0, 1)) : -1,
    blankText: Array.isArray(q.blankAnswers) ? q.blankAnswers.join(', ') : '',
    explanation: q.explanation || '',
    needsReview: !!q.needsReview,
  }
}

function validateItem(it) {
  if (String(it.question || '').trim().length < 10) return 'Question is too short'
  if (it.questionType === 'fib') {
    const blanks = String(it.blankText || '').split(',').map(s => s.trim()).filter(Boolean)
    if (!blanks.length) return 'Add at least one accepted answer'
    return null
  }
  const filled = it.options.map(o => String(o || '').trim())
  if (filled.filter(Boolean).length < 2) return 'Add at least two options'
  if (it.correctIdx < 0 || !filled[it.correctIdx]) return 'Mark the correct option'
  return null
}

function buildPayload(it, courseCode, topic) {
  if (it.questionType === 'fib') {
    return {
      questionType: 'fib', courseCode: courseCode || null, section: topic || undefined,
      question: it.question.trim(),
      blankAnswers: String(it.blankText || '').split(',').map(s => s.trim()).filter(Boolean),
      explanation: String(it.explanation || '').trim(),
    }
  }
  const options = {}
  it.options.forEach((o, i) => { const v = String(o || '').trim(); if (v) options[LETTERS[i]] = v })
  return {
    questionType: 'sba', courseCode: courseCode || null, section: topic || undefined,
    question: it.question.trim(), options, correctAnswer: LETTERS[it.correctIdx],
    explanation: String(it.explanation || '').trim(),
  }
}

// Naive local structure of pasted text (dev fallback only): blank-line
// blocks, A.–D. options, "Answer:" / "Explanation:" lines.
function localParseText(raw) {
  const blocks = String(raw || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
  const out = []
  blocks.forEach((block, bi) => {
    const options = ['', '', '', '']
    const qLines = []
    let correctIdx = -1
    let answerRaw = ''
    const explLines = []
    for (const rawLine of block.split('\n')) {
      const line = rawLine.trim()
      if (!line) continue
      const opt = line.match(/^([A-Da-d])[\.\)]\s+(.*)$/)
      const ans = line.match(/^answer[:\s]+(.*)$/i)
      const expl = line.match(/^explanation[:\s]+(.*)$/i)
      if (opt) { options[LETTERS.indexOf(opt[1].toLowerCase())] = opt[2].trim(); continue }
      if (ans) { answerRaw = ans[1].trim(); continue }
      if (expl) { explLines.push(expl[1].trim()); continue }
      qLines.push(line.replace(/^\d+[\.\)]\s*/, ''))
    }
    const question = qLines.join(' ').trim()
    if (question.length < 10) return
    if (answerRaw) {
      const letterIdx = LETTERS.indexOf(answerRaw.toLowerCase().slice(0, 1))
      if (letterIdx >= 0 && (answerRaw.length === 1 || /^[A-Da-d][\s\.\):,-]/.test(answerRaw) || (options[letterIdx] && answerRaw.toLowerCase().startsWith(options[letterIdx].toLowerCase())))) correctIdx = letterIdx
      if (correctIdx < 0) {
        const hit = options.findIndex(o => o && answerRaw.toLowerCase().startsWith(o.toLowerCase()))
        if (hit >= 0) correctIdx = hit
      }
    }
    const explanation = explLines.join(' ').trim()
    const filled = options.filter(o => o.trim()).length
    if (filled >= 2) {
      out.push({ id: `dev-${Date.now()}-${bi}`, questionType: 'sba', question, options, correctIdx, blankText: '', explanation, needsReview: correctIdx < 0 })
    } else if (/_{2,}/.test(question)) {
      const paren = (question.match(/\(([^)]+)\)\s*$/) || [])[1]?.trim()
      const blanks = (paren || answerRaw || '').split(',').map(s => s.trim()).filter(Boolean)
      if (blanks.length) out.push({ id: `dev-${Date.now()}-${bi}`, questionType: 'fib', question, options, correctIdx: -1, blankText: blanks.join(', '), explanation, needsReview: false })
    }
  })
  return out
}

// Last-resort dev samples when the pasted text has no parseable structure,
// so the preview layout is still visible locally.
function cannedItems(topic) {
  const t = topic || 'this topic'
  const mk = (questionType, question, options, correctIdx, blankText) => ({
    id: `sample-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    questionType, question, options, correctIdx, blankText,
    explanation: 'Sample question generated locally for layout testing.',
    needsReview: false,
  })
  return [
    mk('sba', `Which of the following best defines ${t}?`, ['A field concerned only with computer hardware', 'A field that builds machines capable of intelligent behaviour', 'A branch of mathematics with no practical use', 'The study of electricity in the human body'], 1, ''),
    mk('sba', `Which technique allows a machine to learn patterns directly from data in ${t}?`, ['Hand-coding every rule by hand', 'Store-and-forward telegraphy', 'Machine learning from examples', 'Manual sorting of punch cards'], 2, ''),
    mk('fib', `In ${t}, systems that perceive their environment and act on it are called ____ agents.`, ['', '', '', ''], -1, 'intelligent'),
  ]
}

export default function BulkPage() {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center pb-24"><p className="text-sm text-muted-foreground">Opening bulk upload…</p></div>}>
      <BulkInner />
    </Suspense>
  )
}

function BulkInner() {
  const router = useRouter()
  const params = useSearchParams()
  const presetCourse = params.get('course') || ''
  const presetTopic = params.get('topic') || ''
  const presetType = params.get('type') || ''
  const points = params.get('points') || ''
  // Autosave scope: one draft per course+topic task (or a general draft
  // when arriving without a preset). Cleared on successful submit.
  const draftKey = `apex_bulk_draft:${presetCourse || 'general'}:${presetTopic || 'general'}`

  const [user, setUserState] = useState(null)
  const [ready, setReady] = useState(false)
  const [applyBusy, setApplyBusy] = useState(false)
  const [stage, setStage] = useState('paste') // paste|processing|preview|done
  const [error, setError] = useState('')
  const [courseVal, setCourseVal] = useState(presetCourse)
  const [topicVal, setTopicVal] = useState(presetTopic)
  const [courses, setCourses] = useState([])
  const [text, setText] = useState('')
  const [items, setItems] = useState([])
  const [skipped, setSkipped] = useState(0)
  const [truncated, setTruncated] = useState(false)
  const [progress, setProgress] = useState(null)
  const [submittedCount, setSubmittedCount] = useState(0)
  const [itemErrors, setItemErrors] = useState({})
  const [devFake, setDevFake] = useState(false)
  const [draftNote, setDraftNote] = useState(false)

  useEffect(() => {
    const u = getUser()
    setUserState(u)
    setReady(true)
    if (!u?.token) {
      router.replace(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)
      return
    }
    // Restore any autosaved draft (pasted text and/or preview items).
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null')
      if (saved && (saved.text || (Array.isArray(saved.items) && saved.items.length))) {
        if (typeof saved.text === 'string') setText(saved.text)
        if (!presetCourse && saved.courseVal) setCourseVal(saved.courseVal)
        if (!presetTopic && saved.topicVal) setTopicVal(saved.topicVal)
        if (Array.isArray(saved.items) && saved.items.length) {
          setItems(saved.items)
          setStage('preview')
        }
        if (saved.devFake) setDevFake(true)
        setDraftNote(true)
      }
    } catch {}
    if (!presetCourse) {
      fetch('/api/courses', { headers: authHeaders() })
        .then(r => r.json().catch(() => ({})))
        .then(d => { if (Array.isArray(d.docs)) setCourses(d.docs) })
        .catch(() => {})
    }
  }, [router, presetCourse])

  // Autosave the draft on every change; cleared in submitAll() once every
  // question has been submitted successfully.
  useEffect(() => {
    if (!ready || stage === 'done' || stage === 'processing') return
    try {
      if (!text.trim() && !items.length) { localStorage.removeItem(draftKey); return }
      localStorage.setItem(draftKey, JSON.stringify({ text, items, courseVal, topicVal, devFake, savedAt: Date.now() }))
    } catch {}
  }, [ready, stage, text, items, courseVal, topicVal, devFake, draftKey])

  const allowed = !!user && (!!user.admin || ['editor', 'official', 'admin'].includes(user.role || ''))
  const courseCode = courseVal || presetCourse
  const topic = topicVal || presetTopic
  const color = useMemo(() => colorFor(courseCode), [courseCode])
  const ink = onColor(color)
  // Course color darkened a touch so white text holds AA on the CTA.
  const solid = `color-mix(in srgb, ${color} 86%, black)`
  const ctaStyle = { background: solid, color: ink }
  const btnCls = 'mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-[15px] font-bold shadow-sm transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-50'

  async function apply() {
    if (applyBusy) return
    setApplyBusy(true)
    setError('')
    try {
      const res = await fetch('/api/contributors/apply', { method: 'POST', headers: authHeaders() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Failed (${res.status})`)
      const fresh = { ...user, role: d.role || 'editor' }
      setUser(fresh)
      setUserState(fresh)
    } catch (e) {
      setError(e.message)
    } finally {
      setApplyBusy(false)
    }
  }

  async function processText(e) {
    e.preventDefault()
    if (text.trim().length < 50) { setError('Paste at least one full question (with its answer if you have it).'); return }
    setStage('processing')
    setError('')
    try {
      const d = await api('/api/contribute/bulk-parse', {
        method: 'POST',
        body: JSON.stringify({ text, courseCode: courseCode || null, topic: topic || null }),
      })
      const mapped = (d.questions || []).map(toClientItem)
      if (!mapped.length) throw new Error('No questions could be read from that text. Check the format and try again.')
      setItems(mapped)
      setSkipped(d.skipped || 0)
      setTruncated(!!d.truncated)
      setItemErrors({})
      setDevFake(false)
      setStage('preview')
    } catch (err) {
      if (IS_DEV) {
        // Localhost feel-check: AI down → fake a structured response from
        // the pasted text (or samples) so the preview can be exercised.
        const parsed = localParseText(text)
        setItems(parsed.length ? parsed : cannedItems(topic))
        setSkipped(0)
        setTruncated(false)
        setItemErrors({})
        setDevFake(true)
        setError('')
        setStage('preview')
        return
      }
      setError(err.message)
      setStage('paste')
    }
  }

  function patchItem(id, patch) {
    setItems(prev => prev.map(it => (it.id === id ? { ...it, ...patch } : it)))
  }

  async function submitAll() {
    if (progress) return
    const errs = {}
    items.forEach(it => { const m = validateItem(it); if (m) errs[it.id] = m })
    setItemErrors(errs)
    if (Object.keys(errs).length) {
      setError(`Fix ${Object.keys(errs).length} question${Object.keys(errs).length === 1 ? '' : 's'} first — highlighted below.`)
      return
    }
    setError('')
    const total = items.length
    const failed = []
    let done = 0
    for (const it of items) {
      setProgress({ done, total })
      try {
        await api('/api/contribute/questions', { method: 'POST', body: JSON.stringify(buildPayload(it, courseCode, topic)) })
        done++
      } catch {
        if (IS_DEV) { done++; setDevFake(true) }
        else failed.push(it)
      }
    }
    setProgress(null)
    setSubmittedCount(prev => prev + done)
    if (failed.length) {
      setItems(failed)
      setError(`${done} submitted ✓ · ${failed.length} failed — fix and resubmit the rest.`)
      return
    }
    setItems([])
    // Fully submitted — the autosaved draft has served its purpose.
    try { localStorage.removeItem(draftKey) } catch {}
    setText('')
    setDraftNote(false)
    if (presetType === 'past_questions' && courseCode) {
      try {
        await api('/api/contributors/claim', {
          method: 'POST',
          body: JSON.stringify({ taskKey: `past_questions:${courseCode}:${topic}`, courseCode, type: 'past_questions', action: 'submitted' }),
        })
      } catch {}
    }
    setStage('done')
  }

  if (!ready) return <div className="flex min-h-dvh items-center justify-center pb-24"><p className="text-sm text-muted-foreground">Opening bulk upload…</p></div>
  if (!user) return null

  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-3 pb-24 pt-5 sm:px-4 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8">
      <div className="page-enter mx-auto w-full max-w-2xl" key={stage}>
        <div className="flex items-center gap-2">
          <Link href="/contributors" aria-label="Back to contributors" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
            <ArrowLeft className="size-4" />
          </Link>
          <p className="text-sm font-bold">Bulk upload</p>
          {!!points && <span className="ml-auto rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-600">+{points} pts</span>}
        </div>

        {!allowed ? (
          <section className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5">
            <div className="min-w-0 flex-1">
              <p className="text-base font-extrabold">Apply as a contributor first</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Auto-accepted for now — one tap unlocks editor access.</p>
            </div>
            <button onClick={apply} disabled={applyBusy} style={ctaStyle}
              className="flex shrink-0 items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-extrabold transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
              {applyBusy ? <Loader2 className="size-4 animate-spin" /> : <>Apply to contribute <ArrowRight className="size-4" /></>}
            </button>
            {!!error && <p className="w-full text-xs font-semibold text-red-500">{error}</p>}
          </section>
        ) : stage === 'paste' ? (
          <>
            <section className="mt-6 rounded-3xl p-6 sm:p-7" style={{ background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 68%, black))`, color: ink }}>
              <span className="flex size-11 items-center justify-center rounded-2xl" style={{ background: `color-mix(in srgb, ${ink} 16%, transparent)` }}>
                <Layers className="size-5" />
              </span>
              {courseCode && (
                <p className="mt-4 text-[11px] font-extrabold uppercase tracking-widest" style={{ color: `color-mix(in srgb, ${ink} 74%, transparent)` }}>{courseCode}</p>
              )}
              <h1 title={topic || (courseCode ? 'Past questions' : 'Paste a past paper')}
                className={(courseCode ? 'mt-1 ' : 'mt-4 ') + 'line-clamp-2 text-xl font-extrabold leading-snug tracking-tight break-words sm:text-2xl'}>
                {topic || (courseCode ? 'Past questions' : 'Paste a past paper')}
              </h1>
              <p className="mt-1 max-w-md text-sm" style={{ color: `color-mix(in srgb, ${ink} 74%, transparent)` }}>
                We structure every question for your review before submission.
              </p>
            </section>

            <form onSubmit={processText} className="mt-6 space-y-4">
              {!presetCourse && (
                <div>
                  <label className={labelCls}>Course <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                  <select value={courseVal} onChange={e => setCourseVal(e.target.value)} className={inputCls + ' appearance-none'}>
                    <option value="">Select course…</option>
                    {courses.map(c => <option key={c.code} value={c.code}>{c.code}{c.title ? ` — ${c.title}` : ''}</option>)}
                  </select>
                </div>
              )}
              {!presetTopic && (
                <div>
                  <label className={labelCls}>Topic <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                  <input value={topicVal} onChange={e => setTopicVal(e.target.value)} placeholder="Leave blank if the paper spans topics" className={inputCls} />
                </div>
              )}
              <div>
                <div className="flex items-baseline justify-between">
                  <label htmlFor="bulk-text" className={labelCls}>Past questions as text</label>
                  <span className="text-[11px] tabular-nums text-muted-foreground">{text.length} chars</span>
                </div>
                <textarea id="bulk-text" value={text} onChange={e => setText(e.target.value)} rows={12} autoFocus
                  placeholder={`1. What is the capital of France?\nA. Berlin\nB. Paris\nC. Rome\nD. Madrid\nAnswer: B\n\n2. Water is made of hydrogen and ____ (oxygen)`}
                  className={areaCls + ' font-mono text-[13px] leading-relaxed'} />
                <p className="mt-1.5 text-xs text-muted-foreground">Questions, options A–D, answers and explanations — plain text works. A blank line between questions works best.</p>
                {draftNote && !!text && <p className="mt-1.5 text-xs font-semibold" style={{ color: solid }}>Draft restored — it clears automatically once you submit.</p>}
              </div>
              {!!error && <p className="text-xs font-semibold text-red-500">{error}</p>}
              <button type="submit" disabled={text.trim().length < 50} style={ctaStyle} className={btnCls}>
                Structure questions <ArrowRight className="size-[18px]" />
              </button>
            </form>
          </>
        ) : stage === 'processing' ? (
          <div className="mx-auto mt-20 flex w-full max-w-sm flex-col items-center text-center">
            <Loader2 className="size-10 animate-spin" style={{ color }} />
            <h1 className="mt-5 text-xl font-extrabold tracking-tight">Structuring your questions…</h1>
            <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-muted-foreground">Long papers take a moment.</p>
          </div>
        ) : stage === 'done' ? (
          <div className="mx-auto mt-20 flex w-full max-w-sm flex-col items-center text-center">
            <span className="flex size-16 items-center justify-center rounded-full" style={{ background: solid, color: ink }}>
              <CheckCircle2 className="size-9" />
            </span>
            <h1 className="mt-5 text-xl font-extrabold tracking-tight">{submittedCount} question{submittedCount === 1 ? '' : 's'} submitted ✓</h1>
            <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-muted-foreground">
              Sent for admin review — they join the bank once approved, and your points land with them.
            </p>
            {devFake && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">Dev mode: submissions were faked locally — nothing was saved.</p>}
            <Link href="/contributors" style={ctaStyle} className={btnCls + ' max-w-xs'}>
              Back to contributors <ArrowRight className="size-[18px]" />
            </Link>
          </div>
        ) : (
          <>
            <h1 className="mt-6 text-xl font-extrabold tracking-tight sm:text-2xl">Review your questions</h1>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {items.length} structured question{items.length === 1 ? '' : 's'} — fix anything, then submit all.
              {skipped > 0 && <> {skipped} item{skipped === 1 ? '' : 's'} couldn't be structured and {skipped === 1 ? 'was' : 'were'} skipped.</>}
              {truncated && <> Very long papers are processed in batches — paste the rest after this round.</>}
            </p>
            {devFake && (
              <p className="mt-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                Dev preview — the AI parser isn’t available locally, so this structure is faked from your text.
              </p>
            )}

            <div className="mt-5 space-y-3">
              {items.map((it, idx) => (
                <div key={it.id} className={'rounded-3xl border bg-card p-4 transition-colors sm:p-5 ' + (itemErrors[it.id] ? 'border-red-400/70' : '')}>
                  <div className="flex items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums" style={{ background: solid, color: ink }}>{idx + 1}</span>
                    <select value={it.questionType} onChange={e => patchItem(it.id, { questionType: e.target.value })}
                      className="rounded-full border bg-background px-2.5 py-1 text-[11px] font-extrabold outline-none">
                      <option value="sba">MCQ (SBA)</option>
                      <option value="fib">Fill in the blank</option>
                    </select>
                    {it.needsReview && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-amber-600">Answer needed</span>
                    )}
                    <button type="button" aria-label="Remove question" onClick={() => setItems(prev => prev.filter(x => x.id !== it.id))}
                      className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  <AutoTextarea value={it.question} onChange={e => patchItem(it.id, { question: e.target.value })}
                    placeholder="Question…" className={areaCls + ' mt-4 overflow-hidden text-[15px] font-semibold leading-relaxed'} />
                  {it.questionType === 'fib' ? (
                    <div className="mt-3">
                      <label className={labelCls}>Accepted answers (comma-separated)</label>
                      <input value={it.blankText} onChange={e => patchItem(it.id, { blankText: e.target.value })}
                        placeholder="oxygen, O2" className={inputCls} />
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {it.options.map((opt, oi) => {
                        const sel = it.correctIdx === oi
                        return (
                          <div key={oi} className="flex items-center gap-2">
                            <button type="button" onClick={() => patchItem(it.id, { correctIdx: oi })} aria-label={`Mark option ${LETTERS[oi]} correct`}
                              style={sel ? { background: solid, color: ink } : undefined}
                              className={'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-all active:scale-95 ' + (sel ? '' : 'bg-muted text-muted-foreground hover:text-foreground')}>
                              {LETTERS[oi].toUpperCase()}
                            </button>
                            <input value={opt} onChange={e => patchItem(it.id, { options: it.options.map((o, j) => (j === oi ? e.target.value : o)) })}
                              style={sel ? { background: `color-mix(in srgb, ${color} 12%, transparent)`, boxShadow: `inset 0 0 0 1px ${solid}` } : undefined}
                              placeholder={`Option ${LETTERS[oi].toUpperCase()}`} className={inputCls + ' min-w-0 flex-1'} />
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <div className="mt-3">
                    <label className={labelCls}>Explanation <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                    <AutoTextarea value={it.explanation} onChange={e => patchItem(it.id, { explanation: e.target.value })}
                      placeholder="Why the answer is correct…" className={areaCls + ' overflow-hidden'} />
                  </div>
                  {!!itemErrors[it.id] && <p className="mt-2 text-xs font-semibold text-red-500">{itemErrors[it.id]}</p>}
                </div>
              ))}
            </div>

            <button type="button" onClick={() => setItems(prev => [...prev, { id: `manual-${Date.now()}`, questionType: 'sba', question: '', options: ['', '', '', ''], correctIdx: -1, blankText: '', explanation: '', needsReview: false }])}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed py-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
              <Plus className="size-4" /> Add a question manually
            </button>

            {!!error && <p className="mt-3 text-xs font-semibold text-red-500">{error}</p>}
            <button onClick={submitAll} disabled={!!progress || !items.length} style={ctaStyle} className={btnCls}>
              {progress ? <><Loader2 className="size-[18px] animate-spin" /> Submitting {progress.done}/{progress.total}…</> : <>Submit {items.length} question{items.length === 1 ? '' : 's'} for review <ArrowRight className="size-[18px]" /></>}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
