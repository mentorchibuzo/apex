'use client'

// Apex Contributors workspace: apply (auto-accepted during the pilot),
// gap-generated tasks with claim/start/submit, an activity graph from
// real uploads, and the points leaderboard. Tasks come from
// /api/contributors/tasks; submissions flow through the existing
// /contribute review pipeline.

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight, Building2, CheckCircle2, ClipboardList, GraduationCap, Layers, PenLine, PlayCircle, Headphones,
  NotebookPen, ShieldCheck, FileText, Trophy, Search, Loader2, ChevronDown, ChevronRight, Users,
} from 'lucide-react'
import { getUser, getToken, setUser } from '@/lib/auth'

const TASK_META = {
  missing_resources: { label: 'Needs a PDF', icon: FileText, tint: 'bg-sky-500/10 text-sky-600' },
  past_questions: { label: 'Past questions', icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600' },
  video_resources: { label: 'Video lessons', icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600' },
  audio_resources: { label: 'Audiobooks', icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600' },
  topic_completion: { label: 'Topic notes', icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600' },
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

export default function ContributorsPage() {
  const router = useRouter()
  const [user, setUserState] = useState(null)
  const [me, setMe] = useState(null)
  const [tasks, setTasks] = useState([])
  const [leaders, setLeaders] = useState([])
  const [loading, setLoading] = useState(true)
  const [booted, setBooted] = useState(false)
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [claims, setClaims] = useState({})
  const [busyKey, setBusyKey] = useState('')
  const [applyBusy, setApplyBusy] = useState(false)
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
      const r = await fetch('/api/contributors/me', { headers: authHeaders() })
      if (!r.ok) return
      const d = await r.json().catch(() => ({}))
      setMe(d)
      if (d.claims) setClaims(d.claims)
    } catch {}
  }

  // Tasks default to the signed-in user's department (server resolves it
  // from the token); ?scope=all widens to the public catalogue.
  async function loadTasks(nextScope = 'department') {
    setTasksBusy(true)
    try {
      const url = nextScope === 'all' ? '/api/contributors/tasks?scope=all' : '/api/contributors/tasks'
      const d = await fetch(url, { headers: authHeaders() }).then(r => r.json()).catch(() => ({}))
      if (Array.isArray(d?.tasks)) setTasks(d.tasks)
      if (Number.isFinite(d?.total)) setTotalTasks(d.total)
      if (d?.scope === 'department') { setScope('department'); setHasDept(true) }
      else if (nextScope === 'all') setScope('all')
    } finally {
      setTasksBusy(false)
    }
  }

  useEffect(() => {
    setUserState(getUser())
    ;(async () => {
      const lRes = await fetch('/api/contributors/leaderboard').then(r => r.json()).catch(() => ({}))
      if (Array.isArray(lRes?.leaders)) setLeaders(lRes.leaders)
      await loadTasks('department')
      await loadMe()
      setLoading(false)
      setBooted(true)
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
  useEffect(() => {
    if (me && attainedTiers.length && !activeTier) setActiveTier(attainedTiers[attainedTiers.length - 1])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, activeTier])
  function selectTier(k) {
    setActiveTier(k)
  }
  const organizerActive = ['level', 'dept', 'faculty', 'school'].includes(activeTier)
  const levelViewActive = !!activeTier && activeTier !== 'contributor'
  const [revData, setRevData] = useState(null)
  const [orgData, setOrgData] = useState(null)
  const [orgError, setOrgError] = useState('')
  useEffect(() => {
    if (activeTier !== 'reviewer' || revData) return
    fetch('/api/contributors/review', { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : null))
      .then(d => setRevData(d || { pending: [], recent: [], counts: { pending: 0 } }))
      .catch(() => setRevData({ pending: [], recent: [], counts: { pending: 0 } }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTier])
  useEffect(() => {
    if (!organizerActive || orgData) return
    fetch('/api/contributors/organize', { headers: authHeaders() })
      .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not load your scope'); return d })
      .then(setOrgData)
      .catch(e => { setOrgError(e.message); setOrgData({ courses: [], people: [] }) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTier])
  const schoolName = user?.school || ''
  const schoolAbbr = (schoolName.match(/\(([A-Z][A-Z-]{1,9})\)\s*$/)?.[1]?.replace(/-/g, '') || schoolName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?')
  const orgCourses = orgData?.courses || []
  const emptyTopics = orgCourses.reduce((a, c) => a + (c.topics || []).filter(t => t.empty).length, 0)
  const needWork = orgCourses
    .map(c => ({ code: c.code, title: c.title, emptyCount: (c.topics || []).filter(t => t.empty).length }))
    .filter(c => c.emptyCount > 0)
    .sort((a, b) => b.emptyCount - a.emptyCount)
    .slice(0, 5)
  const hasActivity = !!(me?.activity && me.activity.length)

  async function apply() {
    if (!user) { router.push('/auth?next=/contributors'); return false }
    setApplyBusy(true)
    setErr('')
    try {
      const res = await fetch('/api/contributors/apply', { method: 'POST', headers: authHeaders() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Failed (${res.status})`)
      const fresh = { ...user, role: d.role || 'editor' }
      setUser(fresh)
      setUserState(fresh)
      await loadMe()
      return true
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

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return tasks.filter(t =>
      (typeFilter === 'all' || t.type === typeFilter) &&
      (!needle || `${t.courseCode} ${t.courseTitle} ${t.label} ${t.detail}`.toLowerCase().includes(needle))
    )
  }, [tasks, q, typeFilter])

  const ctaHref = (task) => {
    if (task.type === 'verification') return `/${slugOf(task.courseCode)}`
    const params = new URLSearchParams({ type: task.type, course: task.courseCode, points: String(task.points || '') })
    if (task.topicTitle) params.set('topic', task.topicTitle)
    if (task.topicShort) params.set('topicShort', task.topicShort)
    return `/contributors/start?${params.toString()}`
  }

  const pillBtn = 'flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60'

  if (!booted) return <ContributorsSkeleton />

  return (
    <div style={activeTier ? { background: `color-mix(in srgb, ${TIER_META[activeTier].color} 5%, transparent)` } : undefined} className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-3 pb-24 pt-5 transition-colors duration-500 sm:gap-7 sm:px-4 sm:pt-6 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8 lg:pt-8">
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

      {/* Apex Go level rail: segments fill to your highest level; the page accent follows the active level. */}
      {isContributor && attainedTiers.length > 0 && (
        <section aria-label="Your Apex Go level">
          <div className="flex items-center gap-3">
            <div className="flex flex-1 gap-1" role="tablist" aria-label="Switch level">
              {TIER_ORDER.map(k => {
                const T = TIER_META[k]
                const attained = attainedTiers.includes(k)
                const on = activeTier === k
                if (!attained) return <span key={k} aria-hidden="true" title={`${T.label} — not yet`} className="h-2.5 flex-1 rounded-full bg-muted" />
                return (
                  <button key={k} role="tab" aria-selected={on} aria-label={T.label} title={T.label} onClick={() => selectTier(k)}
                    style={{ background: on ? T.color : `color-mix(in srgb, ${T.color} 45%, transparent)` }}
                    className="h-2.5 flex-1 rounded-full transition-all hover:opacity-80 active:scale-y-150" />
                )
              })}
            </div>
            <span className="shrink-0 text-xs font-extrabold" style={{ color: TIER_META[activeTier]?.color }}>{TIER_META[activeTier]?.label}</span>
          </div>
          {activeTier === 'reviewer' && (
            <div className="page-enter mt-3 rounded-3xl border p-4 sm:p-5" style={{ background: 'color-mix(in srgb, #059669 7%, transparent)', borderColor: 'color-mix(in srgb, #059669 28%, transparent)' }}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-extrabold">Review queue{revData ? ` · ${revData.pending?.length ?? 0} waiting` : ''}</p>
                <Link href="/contributors/review" className="flex items-center gap-1 text-xs font-extrabold text-emerald-600 hover:opacity-80">
                  Open queue <ArrowRight className="size-3.5" />
                </Link>
              </div>
              {revData == null ? (
                <div className="mt-3 space-y-2" aria-hidden="true">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                </div>
              ) : revData.pending?.length ? (
                <ul className="mt-3 space-y-2">
                  {revData.pending.slice(0, 8).map(it => (
                    <li key={`${it.collection}-${it.id}`}>
                      <Link href="/contributors/review" className="flex items-center gap-2 text-sm transition-colors hover:text-emerald-700">
                        <span className="min-w-0 flex-1 truncate font-semibold">{it.title}</span>
                        <span className="shrink-0 text-[11px] font-bold text-muted-foreground">{[it.courseCode, it.author].filter(Boolean).join(' · ')}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">Queue clear ✓ — nothing waiting.</p>
              )}
              {!!revData?.recent?.length && (
                <>
                  <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Your recent verdicts</p>
                  <ul className="mt-2 space-y-1.5">
                    {revData.recent.slice(0, 3).map(it => (
                      <li key={`r-${it.collection}-${it.id}`} className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate text-muted-foreground">{it.title}</span>
                        <span className={'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ' + (it.status === 'rejected' ? 'bg-red-500/10 text-red-600' : 'bg-emerald-500/10 text-emerald-600')}>
                          {it.status === 'rejected' ? 'Declined' : 'Approved'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          {organizerActive && (
            <div key={activeTier} className="page-enter mt-3 rounded-3xl border p-4 sm:p-5" style={{ background: `color-mix(in srgb, ${TIER_META[activeTier].color} 7%, transparent)`, borderColor: `color-mix(in srgb, ${TIER_META[activeTier].color} 28%, transparent)` }}>
              {activeTier === 'school' ? (
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl text-sm font-black text-white" style={{ background: `linear-gradient(135deg, ${TIER_META[activeTier].color}, ${TIER_META[activeTier].color}b3)` }}>{schoolAbbr}</span>
                  <div className="min-w-0">
                    <p className="truncate text-base font-extrabold">{schoolName || 'Your school'}</p>
                    <p className="truncate text-xs text-muted-foreground">{orgData?.scopeLabel || 'Whole school'}</p>
                  </div>
                </div>
              ) : (
                <div className="flex items-baseline gap-2">
                  <p className="text-base font-extrabold">{TIER_META[activeTier].label}</p>
                  {!!orgData?.scopeLabel && <span className="text-xs font-bold text-muted-foreground">{orgData.scopeLabel}</span>}
                </div>
              )}
              <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">{TIER_META[activeTier].line}</p>
              {orgData == null ? (
                <div className="mt-3 space-y-2" aria-hidden="true">
                  <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                </div>
              ) : orgError ? (
                <p className="mt-3 text-xs font-semibold text-red-500">{orgError}</p>
              ) : (
                <>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {[`${orgCourses.length} courses`, `${emptyTopics} empty topics`, `${orgData.people?.length || 0} people`].map(s => (
                      <span key={s} className="rounded-full bg-background/80 px-2.5 py-1 text-[11px] font-extrabold">{s}</span>
                    ))}
                  </div>
                  {needWork.length ? (
                    <ul className="mt-3 space-y-1.5">
                      {needWork.map(c => (
                        <li key={c.code} className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate"><span className="font-bold">{c.code}</span> <span className="text-muted-foreground">{c.title}</span></span>
                          <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">{c.emptyCount} empty</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm text-muted-foreground">No empty topics in your scope ✓</p>
                  )}
                </>
              )}
              <Link href="/contributors/organize" className="mt-4 inline-flex items-center gap-1 text-sm font-extrabold" style={{ color: TIER_META[activeTier].color }}>
                Open organizer console <ArrowRight className="size-3.5" />
              </Link>
            </div>
          )}
        </section>
      )}

      {/* First-time visitors: apply first — auto-accepted, you're in. */}
      {!isContributor && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5">
          <div className="min-w-0 flex-1">
            <p className="text-base font-extrabold">Apply as a contributor</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {user
                ? 'Auto-accepted for now — one tap unlocks editor access so you can start submitting right away.'
                : 'Sign in first, then apply — auto-accepted for now, editor access unlocks instantly.'}
            </p>
          </div>
          {user ? (
            <button onClick={apply} disabled={applyBusy}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
              {applyBusy ? <Loader2 className="size-4 animate-spin" /> : <>Apply to contribute <ArrowRight className="size-4" /></>}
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

      {/* Tasks — contributor view only */}
      <section className={levelViewActive ? 'hidden' : undefined}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-extrabold tracking-tight">What needs your help?</h2>
          <label className="relative ml-auto block w-36 sm:w-44">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search courses…"
              className="w-full rounded-full border bg-card py-1.5 pl-8 pr-3 text-xs font-medium outline-none placeholder:text-muted-foreground/60 focus:border-primary/50" />
          </label>
        </div>

        {/* One compact toolbar: scope + type as pill selects (no chip rows) */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:items-center">
          {(hasDept || scope === 'department') && (
            <label className="relative block sm:w-44">
              <span className="sr-only">Task scope</span>
              <select value={scope} disabled={tasksBusy} onChange={e => loadTasks(e.target.value)}
                className="w-full appearance-none rounded-full border bg-card py-2 pl-3.5 pr-8 text-xs font-bold outline-none transition-colors focus:border-primary/50 disabled:opacity-50">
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
        </div>

        {loading ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map(i => <TaskSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No tasks match right now — try a different search.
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

      {/* My contributions */}
      {isContributor && (
        <section>
          <div className="flex items-center gap-3">
            <h2 className="text-base font-extrabold tracking-tight">My contributions</h2>
            {me?.isReviewer && (
              <Link href="/contributors/review" className="ml-auto flex items-center gap-1 text-xs font-extrabold text-emerald-600 hover:opacity-80">
                <ShieldCheck className="size-3.5" /> Review queue
              </Link>
            )}
            <Link href="/contribute" className={(me?.isReviewer ? '' : 'ml-auto ') + 'flex items-center gap-1 text-xs font-extrabold text-primary hover:opacity-80'}>
              Contributor workspace <ArrowRight className="size-3.5" />
            </Link>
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

      {/* Leaderboard */}
      {!!leaders.length && (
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

      <p className="max-w-xl text-[11px] leading-relaxed text-muted-foreground">
        Tasks are generated from real gaps in the course bank. Contributions go through the normal review flow — approved work earns points and appears on your profile.
      </p>
    </div>
  )
}
