'use client'

// Bulk upload: add a whole past paper at once. Pick "one" for the focused
// single-question form, or "many" to paste raw question text — the server
// structures it in batches (see /api/contribute/bulk-parse) and every
// generated question lands here editable (type, options, correct answer,
// explanation) before anything is submitted to the review pipeline.
import { Suspense, useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft, ArrowRight, CheckCircle2, FileText, Layers, Loader2, Plus, Trash2,
} from 'lucide-react'
import { getUser, getToken, setUser } from '@/lib/auth'
import { colorFor } from '@/lib/plan-colors'

const INTRO_KEY = 'apex_bulk_intro_seen'
const LETTERS = ['a', 'b', 'c', 'd']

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

const labelCls = 'mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground'
const inputCls = 'w-full rounded-full border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const areaCls = 'w-full resize-none rounded-2xl border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const btnCls = 'mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-60'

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
  const filledCount = filled.filter(Boolean).length
  if (filledCount < 2) return 'Add at least two options'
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

  const [user, setUserState] = useState(null)
  const [ready, setReady] = useState(false)
  const [applyBusy, setApplyBusy] = useState(false)
  const [stage, setStage] = useState('choice') // choice|instructions|paste|processing|preview|done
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

  useEffect(() => {
    const u = getUser()
    setUserState(u)
    setReady(true)
    if (!u?.token) {
      router.replace(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)
      return
    }
    if (!presetCourse) {
      fetch('/api/courses', { headers: authHeaders() })
        .then(r => r.json().catch(() => ({})))
        .then(d => { if (Array.isArray(d.docs)) setCourses(d.docs) })
        .catch(() => {})
    }
    // Arriving from a task's Start choice (bulk already chosen there):
    // skip this page's own choice screen.
    if (presetType === 'past_questions') {
      let seen = false
      try { seen = localStorage.getItem(INTRO_KEY) === '1' } catch {}
      setStage(seen ? 'paste' : 'instructions')
    }
  }, [router, presetCourse])

  const allowed = !!user && (!!user.admin || ['editor', 'official', 'admin'].includes(user.role || ''))
  const color = useMemo(() => colorFor(courseVal || presetCourse), [courseVal, presetCourse])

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

  function chooseMany() {
    setError('')
    let seen = false
    try { seen = localStorage.getItem(INTRO_KEY) === '1' } catch {}
    setStage(seen ? 'paste' : 'instructions')
  }

  function chooseOne() {
    if (courseVal || presetCourse) {
      const p = new URLSearchParams({ type: 'past_questions', course: courseVal || presetCourse, choice: 'single' })
      if (topicVal || presetTopic) p.set('topic', topicVal || presetTopic)
      if (points) p.set('points', points)
      router.push(`/contributors/start?${p.toString()}`)
    } else {
      router.push('/contribute')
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
        body: JSON.stringify({ text, courseCode: courseVal || presetCourse || null, topic: topicVal || null }),
      })
      const mapped = (d.questions || []).map(toClientItem)
      if (!mapped.length) throw new Error('No questions could be read from that text. Check the format hints below and try again.')
      setItems(mapped)
      setSkipped(d.skipped || 0)
      setTruncated(!!d.truncated)
      setItemErrors({})
      setStage('preview')
    } catch (err) {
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
        await api('/api/contribute/questions', { method: 'POST', body: JSON.stringify(buildPayload(it, courseVal || presetCourse, topicVal || presetTopic)) })
        done++
      } catch {
        failed.push(it)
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
    if (presetType === 'past_questions' && (courseVal || presetCourse)) {
      try {
        await api('/api/contributors/claim', {
          method: 'POST',
          body: JSON.stringify({ taskKey: `past_questions:${courseVal || presetCourse}:${topicVal || presetTopic}`, courseCode: courseVal || presetCourse, type: 'past_questions', action: 'submitted' }),
        })
      } catch {}
    }
    setStage('done')
  }

  if (!ready) return <div className="flex min-h-dvh items-center justify-center pb-24"><p className="text-sm text-muted-foreground">Opening bulk upload…</p></div>
  if (!user) return null

  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-3 pb-24 pt-5 sm:px-4 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8">
      <div className="mx-auto w-full max-w-2xl">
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
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Applications are auto-accepted for now — one tap unlocks editor access, then you can bulk-upload right here.
              </p>
            </div>
            <button onClick={apply} disabled={applyBusy}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
              {applyBusy ? <Loader2 className="size-4 animate-spin" /> : <>Apply to contribute <ArrowRight className="size-4" /></>}
            </button>
            {!!error && <p className="w-full text-xs font-semibold text-red-500">{error}</p>}
          </section>
        ) : stage === 'choice' ? (
          <>
            <h1 className="mt-8 text-center text-[26px] font-extrabold tracking-tight">Upload one question, or many?</h1>
            <p className="mx-auto mt-2 max-w-[320px] text-center text-sm leading-relaxed text-muted-foreground">
              A single question by hand, or a whole past paper pasted as text.
            </p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <button onClick={chooseOne} className="flex items-start gap-3 rounded-2xl border bg-card p-4 text-left transition-colors hover:bg-muted/60">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><FileText className="size-5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold">Just one question</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">Write a single question with options — the focused form.</span>
                </span>
              </button>
              <button onClick={chooseMany} className="flex items-start gap-3 rounded-2xl border bg-card p-4 text-left transition-colors hover:bg-muted/60">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}CC)` }}><Layers className="size-5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold">Many questions — bulk</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">Paste a whole past paper; we structure every question for your review.</span>
                </span>
              </button>
            </div>
          </>
        ) : stage === 'instructions' ? (
          <div className="mx-auto mt-8 flex w-full max-w-sm flex-col items-center text-center">
            <span className="flex size-16 items-center justify-center rounded-3xl text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${color}, ${color}CC)` }}>
              <Layers className="size-8" />
            </span>
            <h1 className="mt-5 text-xl font-extrabold tracking-tight">How bulk upload works</h1>
            <ol className="mt-5 w-full space-y-2.5 text-left">
              {[
                'Convert your past questions and their answers to plain text — explanations too, if you have them.',
                'Paste everything into the box on the next screen.',
                'We process it in small batches and turn it into structured questions.',
                'You preview every question, fix anything, then submit all at once for review.',
              ].map((s, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-extrabold text-foreground">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            <button onClick={() => setStage('paste')} className={btnCls + ' mt-6 max-w-xs'}>
              Start pasting <ArrowRight className="size-[18px]" />
            </button>
            <button
              onClick={() => { try { localStorage.setItem(INTRO_KEY, '1') } catch {} setStage('paste') }}
              className="mt-3 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
              Never show me again
            </button>
          </div>
        ) : stage === 'processing' ? (
          <div className="mx-auto mt-16 flex w-full max-w-sm flex-col items-center text-center">
            <Loader2 className="size-10 animate-spin text-primary" />
            <h1 className="mt-5 text-xl font-extrabold tracking-tight">Structuring your questions…</h1>
            <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-muted-foreground">
              Reading and formatting your paper in batches so nothing gets invented. Long papers take a moment.
            </p>
          </div>
        ) : stage === 'done' ? (
          <div className="mx-auto mt-16 flex w-full max-w-sm flex-col items-center text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
              <CheckCircle2 className="size-9" />
            </span>
            <h1 className="mt-5 text-xl font-extrabold tracking-tight">{submittedCount} question{submittedCount === 1 ? '' : 's'} submitted ✓</h1>
            <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-muted-foreground">
              Sent for admin review — they join the bank once approved, and your points land with them.
            </p>
            <Link href="/contributors" className={btnCls + ' max-w-xs'}>
              Back to contributors <ArrowRight className="size-[18px]" />
            </Link>
          </div>
        ) : stage === 'paste' ? (
          <>
            <button onClick={() => setStage('choice')} className="mt-6 flex items-center gap-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
              <ArrowLeft className="size-3.5" /> Back
            </button>
            <h1 className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">Paste your past paper</h1>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
              Questions, options (A–D), correct answers and explanations — plain text is perfect. A blank line between questions works best.
            </p>
            <form onSubmit={processText} className="mt-6 space-y-4">
              {!presetCourse && (
                <div>
                  <label className={labelCls}>Course</label>
                  <select value={courseVal} onChange={e => setCourseVal(e.target.value)} className={inputCls + ' appearance-none'}>
                    <option value="">Select course…</option>
                    {courses.map(c => <option key={c.code} value={c.code}>{c.code}{c.title ? ` — ${c.title}` : ''}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className={labelCls}>Topic <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                <input value={topicVal} onChange={e => setTopicVal(e.target.value)} placeholder="Leave blank if the paper spans topics" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Past questions as text</label>
                <textarea value={text} onChange={e => setText(e.target.value)} rows={10} autoFocus
                  placeholder={`1. What is the capital of France?\nA. Berlin\nB. Paris\nC. Rome\nD. Madrid\nAnswer: B\n\n2. Water is made of hydrogen and ____ (oxygen)`}
                  className={areaCls + ' font-mono text-[13px] leading-relaxed'} />
                <p className="mt-1.5 text-right text-[11px] tabular-nums text-muted-foreground">{text.length} chars</p>
              </div>
              {!!error && <p className="text-xs font-semibold text-red-500">{error}</p>}
              <button type="submit" disabled={text.trim().length < 50} className={btnCls}>
                Process questions <ArrowRight className="size-[18px]" />
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="mt-6 text-xl font-extrabold tracking-tight sm:text-2xl">Review your questions</h1>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
              {items.length} structured question{items.length === 1 ? '' : 's'} ready — fix anything, change types, mark correct answers, then submit all.
              {skipped > 0 && <> {skipped} item{skipped === 1 ? '' : 's'} couldn't be structured and {skipped === 1 ? 'was' : 'were'} skipped.</>}
              {truncated && <> Very long papers are processed in batches — paste the rest after this round.</>}
            </p>

            <div className="mt-5 space-y-3">
              {items.map((it, idx) => (
                <div key={it.id} className={'rounded-2xl border bg-card p-4 ' + (itemErrors[it.id] ? 'border-red-300' : '')}>
                  <div className="flex items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-extrabold tabular-nums">{idx + 1}</span>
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
                  <textarea value={it.question} onChange={e => patchItem(it.id, { question: e.target.value })} rows={2}
                    placeholder="Question…" className={areaCls + ' mt-3'} />
                  {it.questionType === 'fib' ? (
                    <div className="mt-3">
                      <label className={labelCls}>Accepted answers (comma-separated)</label>
                      <input value={it.blankText} onChange={e => patchItem(it.id, { blankText: e.target.value })}
                        placeholder="oxygen, O2" className={inputCls} />
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {it.options.map((opt, oi) => (
                        <div key={oi} className="flex items-center gap-2">
                          <button type="button" onClick={() => patchItem(it.id, { correctIdx: oi })} aria-label={`Mark option ${LETTERS[oi]} correct`}
                            className={'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-colors ' + (it.correctIdx === oi ? 'bg-primary text-primary-foreground' : 'border text-muted-foreground hover:bg-muted')}>
                            {LETTERS[oi].toUpperCase()}
                          </button>
                          <input value={opt} onChange={e => patchItem(it.id, { options: it.options.map((o, j) => (j === oi ? e.target.value : o)) })}
                            placeholder={`Option ${LETTERS[oi].toUpperCase()}`} className={inputCls + ' min-w-0 flex-1'} />
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-3">
                    <label className={labelCls}>Explanation <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                    <textarea value={it.explanation} onChange={e => patchItem(it.id, { explanation: e.target.value })} rows={2}
                      placeholder="Why the answer is correct…" className={areaCls} />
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
            <button onClick={submitAll} disabled={!!progress || !items.length} className={btnCls}>
              {progress ? <><Loader2 className="size-[18px] animate-spin" /> Submitting {progress.done}/{progress.total}…</> : <>Submit {items.length} question{items.length === 1 ? '' : 's'} for review <ArrowRight className="size-[18px]" /></>}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
