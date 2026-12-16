'use client'

import { useState, useEffect } from 'react'
import { X, Search, Check, ChevronLeft, Layers, ListVideo, Play } from 'lucide-react'
import { getUser } from '@/lib/auth'
import { colorFor } from '@/lib/plan-colors'
import { Skeleton } from '@/components/ui/skeleton'

// Full-screen takeover: pick ONE course, then All topics or pick.
// Tapping a course moves straight to topics — a single decision per screen.
// Only courses with real content show up: quiz → bank questions,
// flashcards/theory → theory references. Courses are fail-open: if the
// availability probe errors, the course still shows.
const countCache = {}

function normCode(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, ' ').replace(/^([A-Z]+)(\d+)$/, '$1 $2')
}

export default function QuizSetupModal(props) {
  const open = props.open
  const onClose = props.onClose
  const onStart = props.onStart
  const mode = props.mode || 'quiz'
  const modeLabel = props.modeLabel || 'Quiz'
  const startLabel = props.startLabel || ('Start ' + modeLabel)

  const [view, setView] = useState('courses')
  const [planCourses, setPlanCourses] = useState([])
  const [counts, setCounts] = useState({})
  const [countsDone, setCountsDone] = useState(false)
  const [course, setCourse] = useState(null)
  const [topicMode, setTopicMode] = useState('all')
  const [pickedTopics, setPickedTopics] = useState([])
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    if (!open) return
    setView('courses')
    setCourse(null)
    setTopicMode('all')
    setPickedTopics([])
    setQ('')
    setLoaded(false)
    setLoadError(false)
    setCounts({})
    setCountsDone(false)
    let cancelled = false
    async function load() {
      try {
        const u = getUser()
        if (u && u.email) {
          const r = await fetch('/api/plans?email=' + encodeURIComponent(u.email), { cache: 'no-store' })
          const p = await r.json()
          if (!cancelled && p && p.supported && Array.isArray(p.courses) && p.courses.length) {
            setPlanCourses(p.courses)
            return
          }
        }
        if (!cancelled) {
          const r2 = await fetch('/api/courses')
          const d = await r2.json()
          const list = Array.isArray(d) ? d : (d.docs || d.courses || [])
          setPlanCourses(list.map(function (c) { return { code: c.code, title: c.title, topics: [] } }))
        }
      } catch (e) {
        if (!cancelled) setLoadError(true)
      } finally {
        if (!cancelled) setLoaded(true)
      }
    }
    load()
    return function () { cancelled = true }
  }, [open])

  // Availability probe: only list courses that actually have content for
  // this mode. Quiz → /api/questions, flashcards/theory → theory refs.
  // Counts are cached per session so reopening is instant. Fail-open:
  // a failed probe leaves the course visible.
  useEffect(() => {
    if (!open || !loaded || planCourses.length === 0) return
    const kind = mode === 'quiz' ? 'questions' : 'theory'
    let cancelled = false
    async function probe() {
      const entries = await Promise.all(planCourses.map(async function (c) {
        const key = kind + ':' + normCode(c.code)
        if (countCache[key] !== undefined) return [c.code, countCache[key]]
        try {
          const url = kind === 'questions'
            ? '/api/questions?course=' + encodeURIComponent(c.code) + '&limit=0'
            : '/api/theory/references?courseCode=' + encodeURIComponent(c.code) + '&limit=0'
          const r = await fetch(url, { cache: 'no-store' })
          const d = await r.json()
          const n = typeof d.totalDocs === 'number' ? d.totalDocs : null
          countCache[key] = n
          return [c.code, n]
        } catch (e) {
          return [c.code, null]
        }
      }))
      if (cancelled) return
      const map = {}
      entries.forEach(function ([code, n]) { map[code] = n })
      setCounts(map)
      setCountsDone(true)
    }
    probe()
    return function () { cancelled = true }
  }, [open, loaded, planCourses, mode])

  useEffect(() => {
    if (!open) return
    function onKey(e) { if (e.key === 'Escape' && onClose) onClose() }
    window.addEventListener('keydown', onKey)
    // Lock background scroll while the takeover is open.
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return function () {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  function pickCourse(c) {
    setCourse(c)
    setTopicMode('all')
    setPickedTopics([])
    setView('topics')
  }

  function toggleTopic(id) {
    setPickedTopics(function (prev) {
      return prev.indexOf(id) >= 0 ? prev.filter(function (t) { return t !== id }) : prev.concat([id])
    })
  }

  function start() {
    if (!onStart || !course) return
    if (topicMode !== 'all' && pickedTopics.length === 0) return
    onStart({
      course: course.code,
      topics: topicMode === 'all' ? [] : pickedTopics,
    })
  }

  if (!open) return null
  const needle = q.trim().toLowerCase()
  const searched = needle
    ? planCourses.filter(function (c) {
      return (c.code || '').toLowerCase().indexOf(needle) >= 0 || (c.title || '').toLowerCase().indexOf(needle) >= 0
    })
    : planCourses
  // Hide courses confirmed to have zero content for this mode.
  // Null = probe failed → fail-open, still shown.
  const ready = loaded && (countsDone || planCourses.length === 0)
  const filtered = ready ? searched.filter(function (c) { return counts[c.code] !== 0 }) : searched
  const topics = (course && course.topics) || []
  const canStart = !!course && (topicMode === 'all' || pickedTopics.length > 0)
  const emptyHint = mode === 'quiz'
    ? 'No courses with quiz questions yet.'
    : 'No courses with ' + modeLabel.toLowerCase() + ' content yet.'

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background" role="dialog" aria-modal="true" aria-label={modeLabel + ' setup'}>
      <div className="flex items-center gap-2 border-b px-4 py-3">
        {view === 'topics' ? (
          <button onClick={function () { setView('courses') }} aria-label="Back to courses" className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted">
            <ChevronLeft className="size-5" />
          </button>
        ) : (
          <button onClick={onClose} aria-label="Close" className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted">
            <X className="size-5" />
          </button>
        )}
        <span className="min-w-0 flex-1 text-center">
          <span className="block text-base font-extrabold">{view === 'courses' ? 'Pick a course' : (course ? course.code : 'Pick topics')}</span>
          <span className="block text-[11px] text-muted-foreground">{modeLabel} · {view === 'courses' ? 'Step 1 of 2' : 'Step 2 of 2'}</span>
        </span>
        {view === 'topics' ? (
          <button onClick={onClose} aria-label="Close" className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted">
            <X className="size-5" />
          </button>
        ) : <span className="w-10 shrink-0" />}
      </div>

      {view === 'courses' && (
        <>
          <div className="border-b px-4 py-3">
            <div className="relative mx-auto w-full max-w-2xl">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={function (e) { setQ(e.target.value) }}
                placeholder={'Search your courses for ' + modeLabel.toLowerCase()}
                autoFocus
                className="w-full rounded-2xl border bg-card py-3 pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground/60 focus:border-primary"
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-2xl space-y-2 p-4 pb-24">
              {!ready && (
                <div className="space-y-2" aria-label="Loading courses">
                  <Skeleton className="h-16 w-full rounded-2xl" />
                  <Skeleton className="h-16 w-full rounded-2xl" />
                  <Skeleton className="h-16 w-full rounded-2xl" />
                  <Skeleton className="h-16 w-full rounded-2xl" />
                  <Skeleton className="h-16 w-full rounded-2xl" />
                  <p className="pt-2 text-center text-xs text-muted-foreground">Loading your courses…</p>
                </div>
              )}
              {ready && loadError && filtered.length === 0 && (
                <div className="rounded-2xl border border-dashed p-8 text-center">
                  <p className="text-sm font-bold">Couldn&apos;t load courses</p>
                  <p className="mx-auto mt-1 max-w-[260px] text-xs text-muted-foreground">Check your connection and try again.</p>
                  <button onClick={onClose} className="mt-3 inline-block rounded-xl border px-5 py-2 text-xs font-bold">
                    Go back
                  </button>
                </div>
              )}
              {ready && !loadError && filtered.length === 0 && (
                <div className="rounded-2xl border border-dashed p-8 text-center">
                  <p className="text-sm font-bold">{needle ? 'No matches for "' + q.trim() + '"' : emptyHint}</p>
                  <p className="mx-auto mt-1 max-w-[260px] text-xs text-muted-foreground">{needle ? 'Try a different course code or title.' : 'Only courses with ' + modeLabel.toLowerCase() + ' content show up here.'}</p>
                </div>
              )}
              {ready && filtered.length > 0 && filtered.map(function (c) {
                const color = colorFor(c.code)
                const n = counts[c.code]
                const sub = mode === 'quiz'
                  ? (c.title || '') + ' · ' + (c.topics || []).length + ' topics' + (typeof n === 'number' ? ' · ' + n + ' questions' : '')
                  : (c.title || '') + (typeof n === 'number' ? ' · ' + n + ' questions' : '')
                return (
                  <button
                    key={c.code}
                    onClick={function () { pickCourse(c) }}
                    className="flex w-full items-center gap-3 rounded-2xl p-4 text-left text-white transition-all active:scale-[0.99]"
                    style={{ background: 'linear-gradient(135deg, ' + color + ', ' + color + 'CC)' }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-black leading-tight">{c.code}</span>
                      <span className="block truncate text-[11px] text-white/80">{sub}</span>
                    </span>
                    <ChevronLeft className="size-4 shrink-0 rotate-180 text-white/70" />
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}

      {view === 'topics' && course && (
        <>
          <div className="border-b bg-muted/40 px-4 py-3">
            <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-1">
              <button
                onClick={function () { setTopicMode('all') }}
                className={'flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[13px] font-extrabold ' + (topicMode === 'all' ? 'bg-card shadow' : 'text-muted-foreground')}
              >
                <Layers className="size-4" /> All topics
              </button>
              <button
                onClick={function () { setTopicMode('pick') }}
                className={'flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[13px] font-extrabold ' + (topicMode === 'pick' ? 'bg-card shadow' : 'text-muted-foreground')}
              >
                <ListVideo className="size-4" /> Pick{pickedTopics.length > 0 ? ' (' + pickedTopics.length + ')' : ''}
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="mx-auto w-full max-w-2xl pb-24">
              {topicMode === 'all' && (
                <div className="rounded-2xl border bg-muted/40 p-5 text-center">
                  <p className="text-sm font-bold">{course.code} — everything is in play</p>
                  <p className="mx-auto mt-1 max-w-[260px] text-xs text-muted-foreground">Your {modeLabel.toLowerCase()} session will span all {(course.topics || []).length} topics.</p>
                </div>
              )}
              {topicMode === 'pick' && (
                topics.length === 0 ? (
                  <p className="p-6 text-center text-xs text-muted-foreground">No topic breakdown for this course — use All topics.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {topics.map(function (t) {
                      const on = pickedTopics.indexOf(t.id) >= 0
                      return (
                        <button
                          key={t.id}
                          onClick={function () { toggleTopic(t.id) }}
                          className={'flex max-w-full items-center gap-1.5 truncate rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-all active:scale-95 ' + (on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:border-primary/50')}
                        >
                          {on && <Check className="size-3.5 shrink-0" />}
                          <span className="truncate">{t.title}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              )}
            </div>
          </div>
          <div className="border-t bg-background px-4 py-3 pb-8">
            <div className="mx-auto w-full max-w-2xl">
              <button
                onClick={start}
                disabled={!canStart}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-primary py-3.5 text-sm font-extrabold text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
              >
                <Play className="size-4" fill="currentColor" /> {startLabel}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
