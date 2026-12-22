'use client'

// Apex Contributors workspace: apply (admin-approved),
// gap-generated tasks with claim/start/submit, an activity graph from
// real uploads, and the points leaderboard. Tasks come from
// /api/contributors/tasks; submissions flow through the existing
// /contribute review pipeline.

import { Suspense, useState, useEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowRight, Building2, Check, CheckCircle2, ClipboardList, GraduationCap, Layers, PenLine, PlayCircle, Headphones,
  NotebookPen, ShieldCheck, FileText, Trophy, Search, Loader2, ChevronDown, ChevronRight, Users, Sparkles,
} from 'lucide-react'
import { getUser, getToken, setUser } from '@/lib/auth'
import BottomSheet from '@/components/BottomSheet'
import { ReviewerItemEditor, kindMeta } from '@/components/ReviewerItemEditor'
import { AuthorAvatar, authorDisplayName } from '@/components/AuthorChip'
import { OrganizerConsole } from '@/components/OrganizerConsole'
import { TopicOverlayReview } from '@/components/TopicOverlayReview'

const TASK_META = {
  missing_resources: { label: 'Needs a PDF', icon: FileText, tint: 'bg-sky-500/10 text-sky-600' },
  past_questions: { label: 'Past questions', icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600' },
  video_resources: { label: 'Video lessons', icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600' },
  audio_resources: { label: 'Audiobooks', icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600' },
  topic_completion: { label: 'Topic notes', icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600' },
  improve_content: { label: 'Improve content', icon: PenLine, tint: 'bg-orange-500/10 text-orange-600' },
  correct_content: { label: 'Check & correct', icon: ShieldCheck, tint: 'bg-teal-500/10 text-teal-600' },
  new_topic: { label: 'New topic', icon: Sparkles, tint: 'bg-fuchsia-500/10 text-fuchsia-600' },
  verification: { label: 'Needs verification', icon: ShieldCheck, tint: 'bg-teal-500/10 text-teal-600' },
}

// Apex Go levels (see /apex-go). Switcher shows only levels attained:
// contributor/reviewer from role, organizer tiers from admin, a future
// organizer role, or points thresholds (300 / 1000 / 2500).
const TIER_META = {
  contributor: { label: 'Contributor', color: '#0284c7', Icon: PenLine },
  reviewer: { label: 'Reviewer', color: '#059669', Icon: ShieldCheck },
  level: { label: 'Level Organizer', color: '#4f46e5', Icon: Layers, line: 'Owns one level (e.g. 200 Level) in this department — its courses, topics and people.' },
  dept: { label: 'Department Organizer', color: '#7c3aed', Icon: Users, line: 'Owns coverage for one department, every level, until nothing is empty.' },
  faculty: { label: 'Faculty Organizer', color: '#e11d48', Icon: Building2, line: 'Coordinates department organizers across a whole faculty.' },
  school: { label: 'School Organizer', color: '#d97706', Icon: GraduationCap, line: 'Owns Apex Go end to end — 100 Level to Postgraduate.' },
}
const TIER_ORDER = ['contributor', 'reviewer', 'level', 'dept', 'faculty', 'school']

function kindIcon(kind) {
  if (kind === 'question') return { Icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600' }
  if (kind === 'video') return { Icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600' }
  if (kind === 'audio') return { Icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600' }
  if (kind === 'pdf') return { Icon: FileText, tint: 'bg-sky-500/10 text-sky-600' }
  return { Icon: FileText, tint: 'bg-muted text-muted-foreground' }
}

// Review state of one of my contributions (mirrors the history page).
function stateOf(r) {
  if (r.status === 'pending') return 'pending'
  if (r.status === 'rejected') return 'rejected'
  if (r.status === 'revoked') return 'revoked'
  if (r.isPublic === false) return 'private'
  return 'live'
}

const STATE_CHIP = {
  pending: { label: 'In review', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
  live: { label: 'Live', cls: 'bg-emerald-500/10 text-emerald-600' },
  rejected: { label: 'Rejected', cls: 'bg-red-500/10 text-red-600' },
  revoked: { label: 'Removed', cls: 'bg-muted text-muted-foreground' },
  private: { label: 'Private', cls: 'bg-muted text-muted-foreground' },
}

const slugOf = (code) => String(code || '').toLowerCase().replace(/\s+/g, '')

// Remember the last Apex Go level (tab) the user left this page on —
// per account, so a reviewer who leaves on Review lands back on Review
// instead of the default highest tier. ?tier= shared links still win.
const tierStorageKey = () => {
  try { return `apex:lastTier:${(getUser()?.email || '').toLowerCase() || 'anon'}` } catch { return 'apex:lastTier:anon' }
}
function readLastTier() { try { return localStorage.getItem(tierStorageKey()) || '' } catch { return '' } }
function writeLastTier(k) { try { if (k) localStorage.setItem(tierStorageKey(), k) } catch {} }
const fmtN = (n) => Number(n || 0).toLocaleString()

function fmtDate(d) {
  if (!d) return ''
  const dt = new Date(d)
  return isNaN(dt) ? '' : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function authHeaders() {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}` } : {}
}

// Bounded fetch: a slow/hung endpoint must RESOLVE into an error state,
// never leave the page on a skeleton forever.
async function fetchTimeout(url, opts = {}, ms = 15000) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try { return await fetch(url, { ...opts, signal: c.signal }) } finally { clearTimeout(t) }
}

const LEVEL_CLS = ['bg-muted/70', 'bg-primary/25', 'bg-primary/50', 'bg-primary/75', 'bg-primary']
const levelOf = (n) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : 4)

// GitHub-style contribution graph over an adjustable window
// (3 / 6 / 12 months). Cells flex to fill the card width at every
// range; short ranges widen cells instead of growing taller, and a
// minimum width lets long ranges scroll sideways on mobile.
function ContributionGraph({ days, months = 6, statsLine = '' }) {
  const weeks = months === 3 ? 13 : months === 12 ? 52 : 26
  // Short ranges stretch cells wider than tall so the graph fills the
  // card width without towering; a full year stays perfectly square.
  const cellAspect = months === 3 ? 'aspect-[2/1]' : months === 6 ? 'aspect-[3/2]' : 'aspect-square'
  const { cols, monthLabels, total } = useMemo(() => {
    const byDay = new Map((days || []).map(d => [d.date, d.count]))
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const start = new Date(today)
    start.setDate(start.getDate() - (weeks * 7 - 1))
    start.setDate(start.getDate() - start.getDay()) // back to Sunday
    const cols = []
    let total = 0
    for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      const key = d.toISOString().slice(0, 10)
      const count = byDay.get(key) || 0
      total += count
      if (!cols.length || cols[cols.length - 1].length === 7) cols.push([])
      cols[cols.length - 1].push({ date: new Date(d), count })
    }
    const monthLabels = []
    let lastMonth = -1
    cols.forEach((col, i) => {
      const m = col[0]?.date.getMonth()
      if (m !== undefined && m !== lastMonth && i > 0) {
        monthLabels.push({ col: i, label: col[0].date.toLocaleDateString(undefined, { month: 'short' }) })
        lastMonth = m
      }
    })
    return { cols, monthLabels, total }
  }, [days, weeks])

  return (
    <div className="mt-3">
      <div className="overflow-x-auto pb-1">
        <div className="mx-auto flex w-full flex-col gap-1.5" style={{ minWidth: cols.length * 13 }}>
          <div className="relative h-3.5">
            {monthLabels.map((m, i) => (
              <span key={i} className="absolute text-[10px] font-semibold text-muted-foreground" style={{ left: `${(m.col / Math.max(cols.length, 1)) * 100}%` }}>{m.label}</span>
            ))}
          </div>
          <div className="flex gap-1">
            {cols.map((col, wi) => (
              <div key={wi} className="flex flex-1 flex-col gap-1">
                {col.map((cell, di) => (
                  <span
                    key={di}
                    title={`${fmtN(cell.count)} contribution${cell.count === 1 ? '' : 's'} · ${fmtDate(cell.date)}`}
                    className={`w-full rounded-[3px] ${cellAspect} ${LEVEL_CLS[levelOf(cell.count)]}`}
                  />
                ))}
                {Array.from({ length: 7 - col.length }).map((_, i) => (
                  <span key={`f${i}`} className={`w-full rounded-[3px] bg-transparent ${cellAspect}`} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-[11px] text-muted-foreground">
          <span className="font-bold text-foreground">{fmtN(total)}</span> contribution{total === 1 ? '' : 's'} {months === 12 ? 'in the last year' : `in the last ${months} months`}{!!statsLine && <span className="text-muted-foreground/80"> · {statsLine}</span>}
        </p>
        <p className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
          Less
          {LEVEL_CLS.map((c, i) => <span key={i} className={`size-[11px] rounded-[3px] ${c}`} />)}
          More
        </p>
      </div>
    </div>
  )
}

// Empty contribution grid: same shape as the real graph, all cells muted.
// Used while loading (pulsing) and as the no-activity empty state.
function GhostGraph({ pulsing = false }) {
  return (
    <div className={pulsing ? 'animate-pulse' : ''} aria-hidden="true">
      <div className="flex gap-1">
        {Array.from({ length: 26 }).map((_, wi) => (
          <div key={wi} className="flex flex-1 flex-col gap-1">
            {Array.from({ length: 7 }).map((_, di) => (
              <span key={di} className="aspect-[3/2] w-full rounded-[3px] bg-muted/70" />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

// Card-shaped placeholder mirroring a task card's structure.
function TaskSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border bg-card p-3.5" aria-hidden="true">
      <div className="flex items-center gap-2">
        <div className="h-5 w-28 rounded-full bg-muted" />
        <div className="ml-auto h-3 w-20 rounded bg-muted" />
      </div>
      <div className="mt-3 h-4 w-3/4 rounded bg-muted" />
      <div className="mt-2 h-3 w-full rounded bg-muted/70" />
      <div className="mt-1.5 h-3 w-2/3 rounded bg-muted/70" />
      <div className="mt-4 flex items-center gap-2">
        <div className="h-5 w-14 rounded-full bg-muted" />
        <div className="ml-auto h-7 w-20 rounded-full bg-muted" />
      </div>
    </div>
  )
}

// Whole-page loading skeleton: mirrors the real layout (header, apply
// strip, activity graph, task grid) so nothing pops in as bare text.
function ContributorsSkeleton() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-3 pb-24 pt-5 sm:gap-7 sm:px-4 sm:pl-28 sm:pr-6 sm:pt-6 lg:max-w-none lg:pl-32 lg:pr-8 lg:pt-8" role="status" aria-label="Loading contributors">
      <span className="sr-only">Loading…</span>
      <header className="hidden sm:block" aria-hidden="true">
        <div className="h-6 w-44 animate-pulse rounded-md bg-muted" />
        <div className="mt-4 h-9 w-80 max-w-full animate-pulse rounded-lg bg-muted" />
      </header>
      <div className="flex items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5" aria-hidden="true">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-4 w-44 animate-pulse rounded bg-muted" />
          <div className="h-3 w-72 max-w-full animate-pulse rounded bg-muted/70" />
        </div>
        <div className="h-9 w-36 shrink-0 animate-pulse rounded-full bg-muted" />
      </div>
      <section className="-mx-3 bg-transparent px-3 py-4 sm:mx-0 sm:rounded-2xl sm:bg-card sm:p-5" aria-hidden="true">
        <div className="h-4 w-40 animate-pulse rounded bg-muted" />
        <div className="mt-3"><GhostGraph pulsing /></div>
        <div className="mt-3 h-3 w-64 max-w-full animate-pulse rounded bg-muted/70" />
      </section>
      <section aria-hidden="true">
        <div className="flex flex-wrap items-center gap-3">
          <div className="h-5 w-44 animate-pulse rounded bg-muted" />
          <div className="ml-auto h-8 w-36 animate-pulse rounded-full bg-muted sm:w-44" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <div className="h-9 animate-pulse rounded-full bg-muted sm:w-44" />
          <div className="h-9 animate-pulse rounded-full bg-muted sm:w-44" />
        </div>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map(i => <TaskSkeleton key={i} />)}
        </div>
      </section>
    </div>
  )
}

function ContributorsContent() {
  const router = useRouter()
  const [user, setUserState] = useState(null)
  const [me, setMe] = useState(null)
  const [tasks, setTasks] = useState([])
  const [leaders, setLeaders] = useState([])
  const [loading, setLoading] = useState(true)
  const [booted, setBooted] = useState(false)
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [courseFilter, setCourseFilter] = useState('all')
  const [courseOptions, setCourseOptions] = useState([])
  const [courseOpen, setCourseOpen] = useState(false)
  const [courseQ, setCourseQ] = useState('')
  const coursePopRef = useRef(null)
  const [claims, setClaims] = useState({})
  const [busyKey, setBusyKey] = useState('')
  const [applyBusy, setApplyBusy] = useState(false)
  const [requestSent, setRequestSent] = useState(false)
  const [err, setErr] = useState('')
  const [scope, setScope] = useState('all') // 'department' | 'all'
  const [rangeMonths, setRangeMonths] = useState(6)
  const [totalTasks, setTotalTasks] = useState(0)

  // Default range by screen: phones start tight (3M, no sideways scroll),
  // PCs get the full GitHub year. Adjustable afterwards via the pills.
  useEffect(() => {
    const w = window.innerWidth
    setRangeMonths(w < 640 ? 3 : w < 1024 ? 6 : 12)
  }, [])
  const [hasDept, setHasDept] = useState(false)
  const [tasksBusy, setTasksBusy] = useState(false)

  async function loadMe() {
    if (!getToken()) return
    try {
      const r = await fetchTimeout('/api/contributors/me', { headers: authHeaders() })
      if (!r.ok) return
      const d = await r.json().catch(() => ({}))
      setMe(d)
      if (d.claims) setClaims(d.claims)
    } catch {}
  }

  // Tasks default to the signed-in user's department (server resolves it
  // from the token); ?scope=all widens to the public catalogue.
  async function loadTasks(nextScope = 'department', nextCourse = 'all') {
    setTasksBusy(true)
    try {
      const params = new URLSearchParams()
      if (nextScope === 'all' || nextScope === 'organize') params.set('scope', nextScope)
      if (nextCourse && nextCourse !== 'all') params.set('course', nextCourse)
      const qs = params.toString()
      const url = qs ? `/api/contributors/tasks?${qs}` : '/api/contributors/tasks'
      const d = await fetchTimeout(url, { headers: authHeaders() }).then(r => r.json()).catch(() => ({}))
      if (Array.isArray(d?.tasks)) setTasks(d.tasks)
      // Always replace (even with [] on a failed load) — stale options
      // from the previous scope were showing every course under
      // "My department".
      setCourseOptions(Array.isArray(d?.courses) ? d.courses : [])
      if (Number.isFinite(d?.total)) setTotalTasks(d.total)
      if (d?.scope === 'organize') setScope('organize')
      else if (d?.scope === 'department') { setScope('department'); setHasDept(true) }
      else if (nextScope === 'all') setScope('all')
    } catch (e) {
      setErr(e?.name === 'AbortError' ? 'Tasks took too long to load — switch scope or reload to try again.' : 'Could not load tasks right now.')
    } finally {
      setTasksBusy(false)
    }
  }

  // Course popover closes on outside click / Escape.
  useEffect(() => {
    if (!courseOpen) return
    const onDown = (e) => { if (coursePopRef.current && !coursePopRef.current.contains(e.target)) setCourseOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setCourseOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [courseOpen])

  function pickCourse(code) {
    setCourseFilter(code)
    setCourseOpen(false)
    setCourseQ('')
    loadTasks(scope, code)
  }

  useEffect(() => {
    setUserState(getUser())
    ;(async () => {
      try {
        // Concurrent, not a chain: leaderboard / tasks / me are
        // independent, and the skeleton only lifts when all settle.
        await Promise.allSettled([
          fetchTimeout('/api/contributors/leaderboard').then(r => r.json()).catch(() => ({}))
            .then(lRes => { if (Array.isArray(lRes?.leaders)) setLeaders(lRes.leaders) }),
          loadTasks('department'),
          loadMe(),
        ])
      } catch {}
      finally {
        // Always resolve out of the skeleton — a hung endpoint shows the
        // page (with its error state), never an endless loader.
        setLoading(false)
        setBooted(true)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const isContributor = !!me?.isContributor
  const attainedTiers = !me ? [] : (Array.isArray(me.tiers) && me.tiers.length ? me.tiers : [
    ...(me.isContributor ? ['contributor'] : []),
    ...(me.isReviewer ? ['reviewer'] : []),
    ...(me.admin || me.role === 'level_organizer' || (me.points || 0) >= 150 ? ['level'] : []),
    ...(me.admin || me.role === 'dept_organizer' || (me.points || 0) >= 300 ? ['dept'] : []),
    ...(me.admin || me.role === 'faculty_organizer' || (me.points || 0) >= 1000 ? ['faculty'] : []),
    ...(me.admin || me.role === 'school_organizer' || (me.points || 0) >= 2500 ? ['school'] : []),
  ])
  const [activeTier, setActiveTier] = useState('')
  const [tierPopOpen, setTierPopOpen] = useState(false)
  useEffect(() => {
    if (me && attainedTiers.length && !activeTier) {
      // Priority: ?tier= shared link > last level this user left on >
      // highest attained tier (the old first-visit default).
      let initial = attainedTiers[attainedTiers.length - 1]
      const last = readLastTier()
      if (last && attainedTiers.includes(last)) initial = last
      try {
        const t = new URLSearchParams(window.location.search).get('tier')
        if (t && attainedTiers.includes(t)) initial = t
      } catch {}
      writeLastTier(initial)
      setActiveTier(initial)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, activeTier])
  function selectTier(k) {
    writeLastTier(k)
    setActiveTier(k)
    try {
      const qs = new URLSearchParams(window.location.search)
      qs.set('tier', k)
      window.history.replaceState(window.history.state, '', `/contributors?${qs.toString()}`)
    } catch {}
  }
  const organizerActive = ['level', 'dept', 'faculty', 'school'].includes(activeTier)
  const levelViewActive = !!activeTier && activeTier !== 'contributor'
  const [revData, setRevData] = useState(null)
  // Queue panel on THIS page: tapping an item opens the reviewer editor
  // in-context as a sheet over this page (URL ?item=<collection>:<id>) —
  // no jump to another page, no context switch.
  const searchParams = useSearchParams()
  const [revNotice, setRevNotice] = useState('')
  const revParts = (searchParams.get('item') || '').split(':')
  const revOpenItem = revParts.length === 2 && revData?.pending
    ? revData.pending.find(i => i.collection === revParts[0] && i.id === revParts[1]) || null
    : null
  function openRev(item) {
    setRevNotice('')
    const qs = new URLSearchParams(window.location.search)
    qs.set('item', `${item.collection}:${item.id}`)
    router.replace(`/contributors?${qs.toString()}`, { scroll: false })
  }
  function closeRev() {
    const qs = new URLSearchParams(window.location.search)
    qs.delete('item')
    qs.delete('mode')
    const s = qs.toString()
    router.replace(s ? `/contributors?${s}` : '/contributors', { scroll: false })
  }
  async function handleRevDone(action) {
    const was = revOpenItem
    setRevNotice(action === 'approve' ? 'Approved ✓ — now live' : action === 'reject' ? 'Declined — contributor notified with your reason' : 'Edits saved ✓')
    closeRev()
    const d = await fetch('/api/contributors/review', { headers: authHeaders() }).then(r => (r.ok ? r.json() : null)).catch(() => null)
    if (d) setRevData(d)
    if (action === 'edit' && was && d) {
      const fresh = (d.pending || []).find(i => i.collection === was.collection && i.id === was.id)
      if (fresh) openRev(fresh)
    }
  }
  useEffect(() => {
    if (activeTier !== 'reviewer' || revData) return
    fetchTimeout('/api/contributors/review', { headers: authHeaders() }, 20000)
      .then(r => (r.ok ? r.json() : null))
      .then(d => setRevData(d || { pending: [], recent: [], counts: { pending: 0 } }))
      .catch(() => setRevData({ pending: [], recent: [], counts: { pending: 0 } }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTier])
  // No eager /organize fetch here: OrganizerConsole loads it itself.
  // Fetching it twice (once just for the scope label) doubled the
  // heaviest payload on the page.
  useEffect(() => {
    if (organizerActive) loadTasks('organize')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTier])
  const hasActivity = !!(me?.activity && me.activity.length)

  async function apply() {
    if (!user) { router.push('/auth?next=/contributors'); return false }
    setApplyBusy(true)
    setErr('')
    try {
      const res = await fetch('/api/contribute/requests', { method: 'POST', headers: authHeaders() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) {
        // Already a contributor (role changed elsewhere) — just refresh.
        if (res.status === 400) { await loadMe(); return true }
        throw new Error(d.error || `Failed (${res.status})`)
      }
      // Pending admin approval — editor UI stays locked until approved.
      setRequestSent(true)
      return false
    } catch (e) {
      setErr(e.message)
      return false
    } finally {
      setApplyBusy(false)
    }
  }

  async function claim(task, action = 'claim') {
    if (busyKey) return
    if (!user) { router.push('/auth?next=/contributors'); return }
    setBusyKey(task.key)
    setErr('')
    try {
      if (!isContributor && action === 'claim') {
        const ok = await apply()
        if (!ok) return
      }
      const res = await fetch('/api/contributors/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ taskKey: task.key, courseCode: task.courseCode, type: task.type, action }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Failed (${res.status})`)
      setClaims(prev => {
        const next = { ...prev }
        if (action === 'release') delete next[task.key]
        else next[task.key] = d.status || action
        return next
      })
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusyKey('')
    }
  }

  const typeOptions = useMemo(() => {
    const present = [...new Set(tasks.map(t => t.type))]
    return ['all', ...present]
  }, [tasks])

  // Scope changes can remove the selected type — fall back to all.
  useEffect(() => {
    if (typeFilter !== 'all' && !typeOptions.includes(typeFilter)) setTypeFilter('all')
  }, [typeOptions, typeFilter])

  // Same guard for the course pill (options are per-scope).
  useEffect(() => {
    if (courseFilter !== 'all' && courseOptions.length && !courseOptions.some(c => c.code === courseFilter)) setCourseFilter('all')
  }, [courseOptions, courseFilter])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return tasks.filter(t =>
      (typeFilter === 'all' || t.type === typeFilter) &&
      (!needle || `${t.courseCode} ${t.courseTitle} ${t.label} ${t.detail}`.toLowerCase().includes(needle))
    )
  }, [tasks, q, typeFilter])

  const popoverCourses = useMemo(() => {
    const needle = courseQ.trim().toLowerCase()
    if (!needle) return courseOptions
    return courseOptions.filter(c => `${c.code} ${c.title || ''}`.toLowerCase().includes(needle))
  }, [courseOptions, courseQ])

  const ctaHref = (task) => {
    if (task.type === 'new_topic') return `/contribute/${slugOf(task.courseCode)}`
    if (task.type === 'verification' || task.type === 'correct_content') return `/${slugOf(task.courseCode)}`
    const params = new URLSearchParams({ type: task.type, course: task.courseCode, points: String(task.points || '') })
    if (task.topicTitle) params.set('topic', task.topicTitle)
    if (task.topicShort) params.set('topicShort', task.topicShort)
    return `/contributors/start?${params.toString()}`
  }

  const pillBtn = 'flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60'

  if (!booted) return <ContributorsSkeleton />

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-3 pb-24 pt-5 sm:gap-7 sm:px-4 sm:pt-6 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8 lg:pt-8">
      {/* Level dot: one coloured circle, top-right. Tap → popup with
          the circle, your level name, and the level switcher. */}
      {isContributor && attainedTiers.length > 0 && activeTier && TIER_META[activeTier] && (
        <div className="relative flex justify-end">
          <button type="button" onClick={() => setTierPopOpen(v => !v)} aria-label={`Current level: ${TIER_META[activeTier].label} — tap for details`} aria-expanded={tierPopOpen}
            className="flex size-10 items-center justify-center rounded-full text-white shadow-sm transition hover:scale-105 active:scale-95"
            style={{ background: TIER_META[activeTier].color }}>
            {(() => { const I = TIER_META[activeTier].Icon; return <I className="size-5" /> })()}
          </button>
          {tierPopOpen && (
            <>
              <button aria-label="Close level popup" className="fixed inset-0 z-40 cursor-default" onClick={() => setTierPopOpen(false)} />
              <div className="absolute right-0 top-12 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-3xl border bg-card p-4 shadow-xl" role="dialog" aria-label="Your Apex Go level">
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full text-white" style={{ background: TIER_META[activeTier].color }}>
                    {(() => { const I = TIER_META[activeTier].Icon; return <I className="size-6" /> })()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-extrabold">{TIER_META[activeTier].label}</span>
                    <span className="block text-[11px] font-semibold text-muted-foreground">Your current level</span>
                  </span>
                </div>
                {!!TIER_META[activeTier].line && <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">{TIER_META[activeTier].line}</p>}
                {!!me?.progression && (
                  <div className="mt-3 rounded-2xl bg-muted/60 p-3">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>Next: {TIER_META[me.progression.nextTier]?.label}</span>
                      <span className="tabular-nums">{me.progression.score} / {me.progression.threshold} pts</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-background">
                      <div className="h-full rounded-full transition-all" style={{ width: `${me.progression.pct}%`, background: TIER_META[me.progression.nextTier]?.color }} />
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                      {me.progression.pct >= 100
                        ? '90-day threshold reached — seats are top-N by current merit, so keep contributing to hold yours.'
                        : `Earn points in the next 90 days to climb. Approval ${me.progression.approvalRate ?? '—'}% (${me.progression.decided} decided) · recent types: ${(me.progression.types || []).join(', ') || 'none yet'}.`}
                    </p>
                    {me.progression.fullPoints != null && (
                      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
                        Your points, in full — <span className="font-bold text-foreground">{me.progression.fullPoints} pts (90d)</span>
                        {!!me.progression.breakdown && <> · core {me.progression.breakdown.core} · reviews {me.progression.breakdown.reviews} · cards {me.progression.breakdown.cards}</>}
                      </p>
                    )}
                  </div>
                )}
                {!!me && !me.isReviewer && !!me.reviewerProgress && (
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                    Reviewer path: reach <span className="font-bold text-foreground">{me.reviewerProgress.points}/100 pts</span> with ≥60% approval — the review queue unlocks automatically.
                  </p>
                )}
                <div className="mt-3 divide-y divide-border/60 border-t pt-1">
                  {TIER_ORDER.map(k => {
                    const T = TIER_META[k]; const I = T.Icon
                    const attained = attainedTiers.includes(k); const on = activeTier === k
                    return attained ? (
                      <button key={k} type="button" onClick={() => { selectTier(k); setTierPopOpen(false) }} className="flex w-full items-center gap-2.5 rounded-xl py-2 text-left transition hover:bg-muted/60">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-white" style={{ background: T.color }}><I className="size-3.5" /></span>
                        <span className="flex-1 text-sm font-bold">{T.label}</span>
                        {on && <Check className="size-4 shrink-0 text-emerald-600" />}
                      </button>
                    ) : (
                      <div key={k} className="flex items-center gap-2.5 py-2 opacity-50">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><I className="size-3.5" /></span>
                        <span className="flex-1 text-sm font-semibold">{T.label}</span>
                        <span className="text-[10px] font-bold text-muted-foreground">not yet</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Hero — compact, one row */}
      {/* In-page hero is desktop-only; mobile gets the top bar title + apply panel */}
      <header className="hidden sm:block">
          <p className="text-[15px] font-extrabold tracking-tight">
            apex<span className="text-[#ff9f43]">.</span>
          </p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0 max-w-xl">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight sm:text-3xl">Build knowledge together.</h1>
          </div>
          {isContributor && (
            <div className="flex shrink-0 items-center gap-2">
              <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-extrabold text-emerald-600">
                <CheckCircle2 className="size-3.5" /> Contributor
              </span>
              <Link href="/contribute" className={pillBtn}>
                Workspace <ArrowRight className="size-3.5" />
              </Link>
            </div>
          )}
        </div>
        {!!err && <p className="mt-2 text-xs font-semibold text-red-500">{err}</p>}
      </header>

      {/* Level switching lives in the top-right dot popup above. */}
      {isContributor && attainedTiers.length > 0 && (
        <section aria-label="Your Apex Go level">
          {/* Reviewer tier = the queue, and nothing but the queue.
              The queue card stands on its own — NOT nested inside a
              “Review queue · N waiting” panel div. */}
          {activeTier === 'reviewer' && (
            <div className="page-enter mt-4">
              <div className="flex items-center gap-3 px-1">
                <h2 className="text-base font-extrabold tracking-tight">Review queue</h2>
                {revData && (
                  <span className="ml-auto rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">
                    {revData.pending?.length ?? 0} waiting
                  </span>
                )}
              </div>
              {!!revNotice && <p className="mt-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{revNotice}</p>}
              {revData == null ? (
                <div className="mt-3 space-y-2" aria-hidden="true">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                </div>
              ) : revData.pending?.length ? (
                <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border bg-card">
                  {revData.pending.map(it => {
                    const { Icon, tint } = kindMeta(it)
                    return (
                      <button key={`${it.collection}-${it.id}`} type="button" onClick={() => openRev(it)} className="flex min-h-14 w-full items-center gap-2.5 px-3.5 py-3 text-left transition-colors hover:bg-muted/60 active:bg-muted">
                        <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tint}`}><Icon className="size-4" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{it.title}</span>
                          <span className="mt-0.5 flex items-center gap-1.5">
                            <AuthorAvatar item={it} size={18} />
                            <span className="min-w-0 truncate text-[11px] font-bold">{authorDisplayName(it)}</span>
                            {it.courseCode && <span className="shrink-0 text-[11px] text-muted-foreground">· {it.courseCode}</span>}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
                      </button>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Queue clear ✓ — nothing waiting.</p>
              )}
              <TopicOverlayReview />
            </div>
          )}
        </section>
      )}

      {/* First-time visitors: apply first — an admin approves your request. */}
      {!isContributor && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5">
          <div className="min-w-0 flex-1">
            <p className="text-base font-extrabold">Apply as a contributor</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {user
                ? 'An admin reviews every request — once approved, editor access unlocks and you will be notified.'
                : 'Sign in first, then apply — an admin approves your request before editor access unlocks.'}
            </p>
          </div>
          {user ? (
            <button onClick={apply} disabled={applyBusy || requestSent}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
              {applyBusy ? <Loader2 className="size-4 animate-spin" /> : requestSent ? <>Request sent — awaiting admin approval</> : <>Apply to contribute <ArrowRight className="size-4" /></>}
            </button>
          ) : (
            <Link href="/auth?next=/contributors"
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
              Sign in to apply <ArrowRight className="size-4" />
            </Link>
          )}
        </section>
      )}

      {/* Activity — contributor view only; other levels replace it below the rail */}
      {!levelViewActive && (
      <section className="-mx-3 bg-transparent px-3 py-4 sm:mx-0 sm:rounded-2xl sm:bg-card sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold">Contribution activity</h2>
          {hasActivity && (
            <div className="flex shrink-0 rounded-full border bg-card p-0.5">
              {[{ m: 3, label: '3M' }, { m: 6, label: '6M' }, { m: 12, label: '1Y' }].map(o => (
                <button key={o.m} onClick={() => setRangeMonths(o.m)}
                  className={'rounded-full px-2.5 py-1 text-[11px] font-extrabold transition-colors ' + (rangeMonths === o.m ? 'bg-foreground text-background' : 'text-muted-foreground')}>
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {hasActivity ? (
          <ContributionGraph days={me.activity} months={rangeMonths} statsLine={`${loading ? '·' : fmtN(totalTasks || tasks.length)} open tasks · ${fmtN(me?.points)} pts`} />
        ) : (
          <div className="mt-3">
            <GhostGraph />
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              {user
                ? 'Your activity graph appears here once you contribute — claim a task below and make your first upload.'
                : 'Sign in and contribute to see your activity graph here.'}
            </p>
          </div>
        )}
      </section>
      )}

      {/* Organizer tiers = the console, right here on this page.
          As level head: add topics to your level's courses, rename/edit
          topics and courses, organise contributors, message people. */}
      {organizerActive && (
        <div className="page-enter">
          <div className="flex items-center gap-3 px-1">
            <h2 className="text-base font-extrabold tracking-tight" style={{ color: TIER_META[activeTier].color }}>{TIER_META[activeTier].label}</h2>
          </div>
          <OrganizerConsole embedded />
        </div>
      )}

      {/* Tasks an organizer assigned directly to me */}
      {Array.isArray(me?.assignedTasks) && me.assignedTasks.length > 0 && (
        <section className="mb-6">
          <h2 className="text-base font-extrabold tracking-tight">Assigned to you</h2>
          <div className="mt-3 divide-y divide-border overflow-hidden rounded-3xl border bg-card">
            {me.assignedTasks.map(t => (
              <div key={t.id} className="flex items-start gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{t.title}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {[t.courseCode, t.createdByName ? `from ${t.createdByName}` : null, t.dueAt ? `due ${new Date(t.dueAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : null].filter(Boolean).join(' · ')}
                  </span>
                  {!!t.details && <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{t.details}</span>}
                </span>
                <button type="button"
                  onClick={async () => {
                    try {
                      const res = await fetch('/api/contributors/organize', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
                        body: JSON.stringify({ action: 'complete-task', id: t.id }),
                      })
                      if (res.ok) setMe(prev => prev ? { ...prev, assignedTasks: (prev.assignedTasks || []).filter(x => x.id !== t.id) } : prev)
                    } catch {}
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-[11px] font-extrabold text-primary-foreground transition hover:opacity-90">
                  <Check className="size-3.5" /> Mark done
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tasks */}
      <section className={levelViewActive ? 'hidden' : undefined}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-extrabold tracking-tight">What needs your help?</h2>
          <label className="relative ml-auto block w-36 sm:w-44">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search courses…"
              className="w-full rounded-full border bg-card py-1.5 pl-8 pr-3 text-xs font-medium outline-none placeholder:text-muted-foreground/60 focus:border-primary/50" />
          </label>
        </div>

        {/* One compact toolbar: scope + type pill selects, course popover (no chip rows) */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:items-center">
          {(hasDept || scope === 'department' || scope === 'organize') && (
            <label className="relative block sm:w-44">
              <span className="sr-only">Task scope</span>
              <select value={scope} disabled={tasksBusy} onChange={e => { setCourseFilter('all'); setCourseOptions([]); setCourseOpen(false); loadTasks(e.target.value, 'all') }}
                className="w-full appearance-none rounded-full border bg-card py-2 pl-3.5 pr-8 text-xs font-bold outline-none transition-colors focus:border-primary/50 disabled:opacity-50">
                {organizerActive && <option value="organize">My organizer scope</option>}
                <option value="department">My department</option>
                <option value="all">All public tasks</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            </label>
          )}
          <label className="relative block sm:w-44">
            <span className="sr-only">Task type</span>
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
              className="w-full appearance-none rounded-full border bg-card py-2 pl-3.5 pr-8 text-xs font-bold outline-none transition-colors focus:border-primary/50">
              {typeOptions.map(t => (
                <option key={t} value={t}>{t === 'all' ? 'All task types' : TASK_META[t]?.label || t}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          </label>
          {courseOptions.length > 1 && (
            <div ref={coursePopRef} className="relative col-span-2 block sm:col-span-1 sm:w-44">
              <button type="button" disabled={tasksBusy} aria-expanded={courseOpen} aria-label="Filter by course"
                onClick={() => { setCourseOpen(v => !v); setCourseQ('') }}
                className="relative w-full rounded-full border bg-card py-2 pl-3.5 pr-8 text-left text-xs font-bold outline-none transition-colors hover:bg-muted/60 focus:border-primary/50 disabled:opacity-50">
                <span className="block truncate">{courseFilter === 'all' ? 'All courses' : courseFilter}</span>
                <ChevronDown className={`absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground transition-transform ${courseOpen ? 'rotate-180' : ''}`} />
              </button>
              {courseOpen && (
                <div className="absolute left-0 top-full z-40 mt-2 w-72 max-w-[85vw] overflow-hidden rounded-2xl border bg-card shadow-xl">
                  <div className="border-b p-2">
                    <label className="relative block">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input autoFocus value={courseQ} onChange={e => setCourseQ(e.target.value)} placeholder="Search courses…"
                        className="w-full rounded-full border bg-muted/60 py-1.5 pl-8 pr-3 text-xs font-medium outline-none placeholder:text-muted-foreground/60 focus:border-primary/40" />
                    </label>
                  </div>
                  <ul className="max-h-64 overflow-y-auto p-1.5">
                    <li>
                      <button type="button" onClick={() => pickCourse('all')}
                        className={'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted ' + (courseFilter === 'all' ? 'bg-muted/60 font-bold' : 'font-medium')}>
                        <span className="min-w-0 flex-1 truncate">All courses</span>
                        {courseFilter === 'all' && <Check className="size-4 shrink-0 text-emerald-600" />}
                      </button>
                    </li>
                    {popoverCourses.map(c => (
                      <li key={c.code}>
                        <button type="button" onClick={() => pickCourse(c.code)}
                          className={'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted ' + (courseFilter === c.code ? 'bg-muted/60' : '')}>
                          <span className="shrink-0 font-extrabold">{c.code}</span>
                          {c.title && c.title !== c.code && <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.title}</span>}
                          {courseFilter === c.code && <Check className="size-4 shrink-0 text-emerald-600" />}
                        </button>
                      </li>
                    ))}
                    {!popoverCourses.length && (
                      <li className="px-3 py-4 text-center text-xs text-muted-foreground">No courses match</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map(i => <TaskSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            {courseFilter !== 'all' && !q
              ? `No open tasks for ${courseFilter} right now — this course is fully covered ✓`
              : 'No tasks match right now — try a different search.'}
          </p>
        ) : (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map(task => {
              const meta = TASK_META[task.type] || TASK_META.missing_resources
              const Icon = meta.icon
              const status = claims[task.key]
              const busy = busyKey === task.key
              return (
                <div key={task.key} className="flex flex-col rounded-2xl border bg-card p-3.5">
                  <div className="flex items-center gap-2">
                    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${meta.tint}`}>
                      <Icon className="size-3" /> {meta.label}
                    </span>
                    <span className="ml-auto truncate text-[11px] font-semibold text-muted-foreground">{task.dept} · {task.level}</span>
                  </div>
                  <p className="mt-2.5 line-clamp-2 break-words text-sm font-bold leading-snug" title={task.label}>{task.label}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{task.detail}</p>
                  <div className="mt-auto flex items-center gap-2 pt-3">
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-600">+{task.points} pts</span>
                    <span className="ml-auto flex items-center gap-2">
                      {status === 'submitted' ? (
                        <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-extrabold text-emerald-600">
                          <CheckCircle2 className="size-3.5" /> Submitted
                        </span>
                      ) : status === 'claimed' ? (
                        <>
                          <button onClick={() => claim(task, 'submitted')} disabled={busy} className="text-[11px] font-bold text-muted-foreground underline-offset-2 hover:underline disabled:opacity-50">
                            Mark submitted
                          </button>
                          <Link href={ctaHref(task)} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-[11px] font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.97]">
                            Start <ArrowRight className="size-3" />
                          </Link>
                        </>
                      ) : (
                        <button onClick={() => claim(task, 'claim')} disabled={busy}
                          className="flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-extrabold transition-colors hover:bg-muted disabled:opacity-50">
                          {busy ? <Loader2 className="size-3 animate-spin" /> : 'Claim task'}
                        </button>
                      )}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* My contributions — hidden on Reviewer/Organizer tiers: those views are queue/console only */}
      {!levelViewActive && isContributor && (
        <section>
          <div className="flex items-center gap-3">
            <h2 className="text-base font-extrabold tracking-tight">My contributions</h2>
          </div>
          {(me?.recent || []).length === 0 ? (
            <p className="mt-3 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Nothing yet — claim a task above and make your first contribution.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-border rounded-2xl border bg-card">
              {(me?.recent || []).map(r => {
                const { Icon, tint } = kindIcon(r.itemKind)
                const chip = STATE_CHIP[stateOf(r)]
                return (
                  <Link key={r.id} href={`/contributors/history/${r.id}${r.src === 'question' ? '?kind=question' : ''}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60">
                    <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${tint}`}><Icon className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{r.title}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{r.courseCode || 'No course'}{r.topic ? ` · ${r.topic}` : ''} · {fmtDate(r.createdAt)}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${chip.cls}`}>{chip.label}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
                  </Link>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Leaderboard — hidden on Reviewer/Organizer tiers: those views are queue/console only */}
      {!levelViewActive && !!leaders.length && (
        <section>
          <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight">
            <Trophy className="size-4 text-amber-500" /> Leaderboard
          </h2>
          <div className="mt-3 divide-y divide-border rounded-2xl border bg-card">
            {leaders.map((l, i) => {
              const mine = me && l.email === me.email
              const initial = String(l.name || l.email || '?').trim().charAt(0).toUpperCase()
              return (
                <div key={l.email} className={`flex items-center gap-3 px-4 py-2.5 ${mine ? 'bg-primary/5' : ''}`}>
                  <span className={'w-6 shrink-0 text-center text-sm font-extrabold tabular-nums ' + (i === 0 ? 'text-amber-500' : 'text-muted-foreground')}>{i + 1}</span>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-extrabold">{initial}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{l.name || l.email}{mine ? ' (you)' : ''}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{[l.department, l.level].filter(Boolean).join(' · ') || l.email}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="text-sm font-extrabold tabular-nums">{fmtN(l.points)}</span>{' '}
                    <span className="text-[11px] font-semibold text-muted-foreground">pts</span>
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {!levelViewActive && (
        <p className="max-w-xl text-[11px] leading-relaxed text-muted-foreground">
          Tasks are generated from real gaps in the course bank. Contributions go through the normal review flow — approved work earns points and appears on your profile.
        </p>
      )}

      {revOpenItem && (
        <BottomSheet title="Review item" wide onClose={closeRev}>
          <ReviewerItemEditor key={`${revOpenItem.collection}-${revOpenItem.id}`} item={revOpenItem} onDone={handleRevDone} />
        </BottomSheet>
      )}
    </div>
  )
}

export default function ContributorsPage() {
  return (
    <Suspense>
      <ContributorsContent />
    </Suspense>
  )
}
