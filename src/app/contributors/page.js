'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  PenLine, ArrowRight, CheckCircle2, ClipboardList, PlayCircle, Headphones,
  NotebookPen, ShieldCheck, FileText, Trophy, Search, Loader2,
} from 'lucide-react'
import { getUser, getToken, setUser } from '@/lib/auth'

const TASK_META = {
  missing_resources: { label: 'Needs resources', icon: FileText, tint: 'bg-sky-500/10 text-sky-600' },
  past_questions: { label: 'Past questions', icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600' },
  video_resources: { label: 'Video lessons', icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600' },
  audio_resources: { label: 'Audiobooks', icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600' },
  topic_completion: { label: 'Topic notes', icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600' },
  verification: { label: 'Needs verification', icon: ShieldCheck, tint: 'bg-teal-500/10 text-teal-600' },
}

function kindIcon(kind) {
  if (kind === 'video') return { Icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600' }
  if (kind === 'audio') return { Icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600' }
  if (kind === 'pdf') return { Icon: FileText, tint: 'bg-sky-500/10 text-sky-600' }
  return { Icon: FileText, tint: 'bg-muted text-muted-foreground' }
}

const slugOf = (code) => String(code || '').toLowerCase().replace(/\s+/g, '')

function fmtDate(d) {
  if (!d) return ''
  const dt = new Date(d)
  return isNaN(dt) ? '' : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function authHeaders() {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}` } : {}
}

export default function ContributorsPage() {
  const router = useRouter()
  const [user, setUserState] = useState(null)
  const [me, setMe] = useState(null)
  const [tasks, setTasks] = useState([])
  const [leaders, setLeaders] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [claims, setClaims] = useState({})
  const [busyKey, setBusyKey] = useState('')
  const [applyBusy, setApplyBusy] = useState(false)
  const [err, setErr] = useState('')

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

  useEffect(() => {
    setUserState(getUser())
    ;(async () => {
      const [tRes, lRes] = await Promise.allSettled([
        fetch('/api/contributors/tasks').then(r => r.json()),
        fetch('/api/contributors/leaderboard').then(r => r.json()),
      ])
      if (tRes.status === 'fulfilled' && Array.isArray(tRes.value?.tasks)) setTasks(tRes.value.tasks)
      if (lRes.status === 'fulfilled' && Array.isArray(lRes.value?.leaders)) setLeaders(lRes.value.leaders)
      setLoading(false)
    })()
    loadMe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const isContributor = !!me?.isContributor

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

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return tasks.filter(t =>
      (typeFilter === 'all' || t.type === typeFilter) &&
      (!needle || `${t.courseCode} ${t.courseTitle} ${t.label} ${t.detail}`.toLowerCase().includes(needle))
    )
  }, [tasks, q, typeFilter])

  const ctaHref = (task) => {
    if (task.type === 'verification') return `/${slugOf(task.courseCode)}`
    const tab = { missing_resources: 'pdf', video_resources: 'video', audio_resources: 'audio', topic_completion: 'text' }[task.type]
    return `/contribute/${slugOf(task.courseCode)}${tab ? `?tab=${tab}` : ''}${tab ? '&' : '?'}add=1`
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 pb-24 pt-6 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8 lg:pt-8">
      {/* Hero */}
      <header>
        <p className="flex items-center gap-2 text-sm font-extrabold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary"><PenLine className="size-4" /></span>
          apex<span className="text-primary">.</span>
          <span className="font-semibold text-muted-foreground">Contributors</span>
        </p>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Build knowledge together.</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
          Help make quality learning resources available to every student. Pick a task, contribute, and get recognized.
        </p>
      </header>

      {/* Apply / member state */}
      {!isContributor && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Become a contributor</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {user
                ? 'Applications are auto-accepted for now — editor access unlocks instantly so you can start submitting right away.'
                : 'Sign in, then apply — applications are auto-accepted for now and unlock editor access instantly.'}
            </p>
          </div>
          {user ? (
            <button onClick={apply} disabled={applyBusy}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
              {applyBusy ? <Loader2 className="size-4 animate-spin" /> : <>Apply to contribute <ArrowRight className="size-4" /></>}
            </button>
          ) : (
            <Link href="/auth?next=/contributors"
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
              Sign in to apply <ArrowRight className="size-4" />
            </Link>
          )}
        </div>
      )}
      {isContributor && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold text-emerald-600">
            <CheckCircle2 className="size-4 shrink-0" /> You’re a contributor
          </p>
          <Link href="/contribute" className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
            Open contributor workspace <ArrowRight className="size-3.5" />
          </Link>
        </div>
      )}
      {!!err && <p className="text-xs font-semibold text-red-500">{err}</p>}

      {/* Stats */}
      <div className="grid max-w-lg grid-cols-3 gap-3">
        <div>
          <p className="text-3xl font-extrabold tabular-nums">{loading ? '·' : tasks.length}</p>
          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Available tasks</p>
        </div>
        <div>
          <p className="text-3xl font-extrabold tabular-nums">{me?.contributionsCount ?? 0}</p>
          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Your contributions</p>
        </div>
        <div>
          <p className="text-3xl font-extrabold tabular-nums">{me?.points ?? 0}</p>
          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Your points</p>
        </div>
      </div>

      {/* Tasks */}
      <section>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-extrabold tracking-tight">What needs your help?</h2>
          <span className="text-xs font-semibold text-muted-foreground">{filtered.length} open task{filtered.length === 1 ? '' : 's'}</span>
          <div className="ml-auto flex-1 sm:max-w-[220px] sm:flex-none">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search courses…"
                className="w-full rounded-full border bg-card py-2 pl-8 pr-3 text-xs font-medium outline-none placeholder:text-muted-foreground/60 focus:border-primary/50" />
            </label>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {typeOptions.map(t => (
            <button key={t} onClick={() => setTypeFilter(t)}
              className={'rounded-full px-3 py-1.5 text-[11px] font-extrabold transition-colors ' + (typeFilter === t ? 'bg-foreground text-background' : 'border text-muted-foreground hover:bg-muted')}>
              {t === 'all' ? 'All tasks' : TASK_META[t]?.label || t}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map(i => <div key={i} className="h-36 animate-pulse rounded-2xl bg-muted" />)}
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
                <div key={task.key} className="flex flex-col rounded-2xl border bg-card p-4">
                  <div className="flex items-center gap-2">
                    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${meta.tint}`}>
                      <Icon className="size-3" /> {meta.label}
                    </span>
                    <span className="ml-auto truncate text-[11px] font-semibold text-muted-foreground">{task.dept} · {task.level}</span>
                  </div>
                  <p className="mt-3 text-sm font-bold leading-snug">{task.label}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{task.detail}</p>
                  {task.courseTitle && <p className="mt-1 truncate text-[11px] text-muted-foreground/80">{task.courseTitle}</p>}
                  <div className="mt-auto flex items-center gap-2 pt-4">
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-600">+{task.points} pts</span>
                    <span className="text-[11px] font-semibold text-muted-foreground">{task.count} topic{task.count === 1 ? '' : 's'}</span>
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
            <h2 className="text-lg font-extrabold tracking-tight">My contributions</h2>
            <Link href="/contribute" className="ml-auto flex items-center gap-1 text-xs font-extrabold text-primary hover:opacity-80">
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
                return (
                  <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tint}`}><Icon className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{r.title}</span>
                      <span className="block text-[11px] text-muted-foreground">{r.courseCode || 'No course'} · {fmtDate(r.createdAt)}</span>
                    </span>
                    {r.isPublic
                      ? <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-600">+10 pts</span>
                      : <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">Private</span>}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Leaderboard */}
      {!!leaders.length && (
        <section>
          <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <Trophy className="size-5 text-amber-500" /> Leaderboard
          </h2>
          <div className="mt-3 divide-y divide-border rounded-2xl border bg-card">
            {leaders.map((l, i) => {
              const mine = me && l.email === me.email
              const initial = String(l.name || l.email || '?').trim().charAt(0).toUpperCase()
              return (
                <div key={l.email} className={`flex items-center gap-3 px-4 py-3 ${mine ? 'bg-primary/5' : ''}`}>
                  <span className={'w-6 shrink-0 text-center text-sm font-extrabold tabular-nums ' + (i === 0 ? 'text-amber-500' : 'text-muted-foreground')}>{i + 1}</span>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-extrabold">{initial}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{l.name || l.email}{mine ? ' (you)' : ''}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{[l.department, l.level].filter(Boolean).join(' · ') || l.email}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="text-sm font-extrabold tabular-nums">{l.points}</span>{' '}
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
