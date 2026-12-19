'use client'

// Department (and Faculty) Organizer workspace: department front
// profile (logo upload, name, tagline, bio), a department-scoped
// activity graph with content-type breakdown + top contributors, and
// organizer-assigned tasks. Courses/topics/people management stays in
// the generic console below. Stats load lazily on the Activity tab.

import { useEffect, useRef, useState } from 'react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  Building2, Check, ClipboardList, ImagePlus, Loader2, Minus, Plus, Trash2, TrendingDown, TrendingUp,
} from 'lucide-react'
import { getToken } from '@/lib/auth'

const DEPT_COLOR = '#7c3aed'
const inputCls = 'w-full rounded-2xl border border-transparent bg-muted/70 px-4 py-2.5 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const sectionLabel = 'px-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground'

async function post(body) {
  const t = getToken()
  const res = await fetch('/api/contributors/organize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: JSON.stringify(body),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
  return d
}

async function uploadImage(file) {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('folder', 'gss-quiz/departments')
  const t = getToken()
  const res = await fetch('/api/upload', { method: 'POST', headers: t ? { Authorization: `Bearer ${t}` } : {}, body: fd })
  const d = await res.json().catch(() => ({}))
  if (!res.ok || !d.url) throw new Error(d.error || 'Upload failed — try again')
  return d.url
}

function Trend({ cur, prev }) {
  if (!prev) return cur > 0
    ? <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400">new</span>
    : <span className="text-[11px] font-semibold text-muted-foreground">—</span>
  const pct = Math.round(((cur - prev) / prev) * 100)
  if (pct === 0) return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground"><Minus className="size-3" />steady</span>
  return pct > 0
    ? <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400"><TrendingUp className="size-3" />{pct}%</span>
    : <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-500"><TrendingDown className="size-3" />{Math.abs(pct)}%</span>
}

const TYPE_ROWS = [
  ['materials', 'Uploads & files', 'bg-emerald-500'],
  ['readings', 'Notes & readings', 'bg-violet-500'],
  ['questions', 'Past questions', 'bg-sky-500'],
  ['flashcards', 'Flashcards', 'bg-amber-500'],
]

export function DepartmentOrganizerWorkspace({ data, onChanged }) {
  const dp = data?.departmentProfile || {}
  const myEmail = String(data?.email || '').toLowerCase()
  const [tab, setTab] = useState('profile')
  const [name, setName] = useState(dp.name || '')
  const [tagline, setTagline] = useState(dp.tagline || '')
  const [bio, setBio] = useState(dp.bio || '')
  const [logoUrl, setLogoUrl] = useState(dp.logoUrl || '')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const logoRef = useRef(null)

  // Tasks
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDetails, setTaskDetails] = useState('')
  const [taskCourse, setTaskCourse] = useState('')
  const [taskAssignee, setTaskAssignee] = useState('')
  const [taskDue, setTaskDue] = useState('')
  const tasks = data?.organizerTasks || []
  const people = data?.people || []
  const courseOptions = (data?.courses || []).map(c => c.code).sort()

  // Stats (lazy on Activity tab, server-cached 60s)
  const [stats, setStats] = useState(null)
  const [statsLoading, setStatsLoading] = useState(true)
  useEffect(() => {
    if (tab !== 'activity' || stats || !statsLoading) return
    let alive = true
    ;(async () => {
      try {
        const t = getToken()
        const res = await fetch('/api/contributors/organize?stats=1', { headers: t ? { Authorization: `Bearer ${t}` } : {} })
        const d = await res.json().catch(() => ({}))
        if (alive && res.ok) setStats(d.stats || null)
      } catch {}
      if (alive) setStatsLoading(false)
    })()
    return () => { alive = false }
  }, [tab, stats, statsLoading])

  async function run(key, fn, okMsg) {
    setBusy(key); setError(''); setNotice('')
    try {
      await fn()
      if (okMsg) setNotice(okMsg)
      onChanged?.()
    } catch (e) {
      setError(e.message || 'Something went wrong')
    } finally {
      setBusy('')
    }
  }

  const saveProfile = (patch = {}, key = 'profile') => run(key, () => post({
    action: 'set-department-profile', code: data?.departmentCode || dp.code || '',
    name, tagline, bio, logoUrl, ...patch,
  }), 'Department profile saved ✓')

  async function onPickLogo(file) {
    if (!file) return
    setBusy('logo-up'); setError('')
    try {
      const url = await uploadImage(file)
      setLogoUrl(url)
      await post({ action: 'set-department-profile', code: data?.departmentCode || dp.code || '', name, tagline, bio, logoUrl: url })
      setNotice('Department logo updated ✓')
      onChanged?.()
    } catch (e) {
      setError(e.message || 'Upload failed')
    } finally {
      setBusy('')
    }
  }

  const fmtDue = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null
  const typeMax = stats ? Math.max(1, ...TYPE_ROWS.map(([k]) => stats.byType?.[k] || 0)) : 1

  return (
    <div className="mt-6 space-y-4">
      {!!notice && <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {!!error && <p className="text-xs font-semibold text-red-500">{error}</p>}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Department organizer sections">
        {[
          ['profile', 'Profile', Building2],
          ['activity', 'Activity', TrendingUp],
          ['tasks', 'Tasks', ClipboardList],
        ].map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition-colors ' + (tab === key ? 'bg-foreground text-background' : 'border bg-card text-muted-foreground hover:text-foreground')}>
            <Icon className="size-3.5" />{label}
            {key === 'tasks' && tasks.filter(t => t.status === 'open').length > 0 && (
              <span className={'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ' + (tab === key ? 'bg-background/20 text-background' : 'bg-muted text-muted-foreground')}>
                {tasks.filter(t => t.status === 'open').length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Department profile ───────────────────────────────────── */}
      {tab === 'profile' && (
        <section>
          <p className={sectionLabel}>Department front profile{data?.departmentCode ? ` · ${data.departmentCode}` : ''}</p>
          <div className="mt-2 rounded-3xl border bg-card p-4">
            <div className="flex items-center gap-3">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" className="size-16 shrink-0 rounded-2xl border object-cover" />
              ) : (
                <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl border bg-muted text-xl font-extrabold text-muted-foreground">
                  {(name || data?.departmentCode || 'D').trim().charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-extrabold">{name.trim() || 'Your department'}</p>
                <p className="truncate text-xs text-muted-foreground">{tagline.trim() || 'Add a tagline below — it shows beside your logo.'}</p>
              </div>
              <button type="button" onClick={() => logoRef.current?.click()} disabled={busy === 'logo-up'}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-extrabold transition hover:bg-foreground/5 disabled:opacity-50">
                {busy === 'logo-up' ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
                {logoUrl ? 'Change logo' : 'Upload logo'}
              </button>
              <input ref={logoRef} type="file" accept="image/*" className="hidden"
                onChange={e => { onPickLogo(e.target.files?.[0]); e.target.value = '' }} />
            </div>
            <div className="mt-4 space-y-2.5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input value={name} onChange={e => setName(e.target.value)} placeholder="Department name — e.g. Computer Science" className={inputCls} />
                <input value={tagline} onChange={e => setTagline(e.target.value)} placeholder="Tagline — e.g. Code · Learn · Build" className={inputCls} />
              </div>
              <textarea value={bio} onChange={e => setBio(e.target.value)} rows={3} placeholder="Short note about this department — focus areas, societies, what your people are known for…" className={inputCls + ' resize-none'} />
              <div className="grid gap-2.5 sm:grid-cols-[1fr_auto]">
                <input value={logoUrl} onChange={e => setLogoUrl(e.target.value)} placeholder="Logo link (https://…) — or upload above" inputMode="url" className={inputCls} />
                <button type="button" onClick={() => saveProfile()} disabled={!!busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: DEPT_COLOR }}>
                  {busy === 'profile' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save profile
                </button>
              </div>
            </div>
          </div>
          <p className="mt-2 px-1 text-[11px] leading-relaxed text-muted-foreground">
            Courses, topics and people for this department are managed in the sections below — add courses, edit topics, and message your contributors there.
          </p>
        </section>
      )}

      {/* ── Department activity ──────────────────────────────────── */}
      {tab === 'activity' && (
        <section>
          <p className={sectionLabel}>How your department is doing · last 30 days</p>
          {statsLoading && !stats ? (
            <div className="mt-2 space-y-2.5" aria-busy="true">
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                {[0, 1, 2, 3].map(i => <div key={i} className="h-24 rounded-3xl border bg-muted/50 animate-pulse" />)}
              </div>
              <div className="h-64 rounded-3xl border bg-muted/50 animate-pulse" />
            </div>
          ) : stats ? (
            <>
              <div className="mt-2 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                {[
                  { label: 'Contributions', cur: stats.totals.contributions, prev: stats.prev.contributions },
                  { label: 'Reviews done', cur: stats.totals.reviews, prev: stats.prev.reviews },
                  { label: 'New members', cur: stats.totals.members, prev: stats.prev.members },
                ].map(s => (
                  <div key={s.label} className="rounded-3xl border bg-card p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{s.label}</p>
                    <p className="mt-1 text-2xl font-extrabold tabular-nums">{s.cur}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground"><Trend cur={s.cur} prev={s.prev} /> vs prior 30 days</p>
                  </div>
                ))}
                <div className="rounded-3xl border bg-card p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Active contributors</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums">{stats.activeContributors}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">created something this month</p>
                </div>
              </div>

              <div className="mt-2.5 rounded-3xl border bg-card p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">What is being contributed</p>
                <div className="mt-3 space-y-2.5">
                  {TYPE_ROWS.map(([k, label, bar]) => {
                    const n = stats.byType?.[k] || 0
                    return (
                      <div key={k} className="flex items-center gap-3">
                        <span className="w-32 shrink-0 truncate text-xs font-semibold text-muted-foreground">{label}</span>
                        <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                          <span className={`block h-full rounded-full ${bar}`} style={{ width: `${Math.max(n ? 4 : 0, Math.round((n / typeMax) * 100))}%` }} />
                        </span>
                        <span className="w-10 shrink-0 text-right text-xs font-extrabold tabular-nums">{n}</span>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="mt-2.5 rounded-3xl border bg-card p-4">
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={stats.days} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
                      <defs>
                        <linearGradient id="dept-contrib" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="dept-reviews" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.3} />
                          <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" strokeOpacity={0.08} />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} interval={4} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} width={40} />
                      <Tooltip contentStyle={{ borderRadius: 14, border: '1px solid rgba(128,128,128,0.25)', fontSize: 12, fontWeight: 700 }} labelStyle={{ fontWeight: 800 }} />
                      <Area type="monotone" dataKey="contributions" name="Contributions" stroke="#10b981" strokeWidth={2.5} fill="url(#dept-contrib)" dot={false} activeDot={{ r: 3.5 }} />
                      <Area type="monotone" dataKey="reviews" name="Reviews" stroke="#0ea5e9" strokeWidth={2.5} fill="url(#dept-reviews)" dot={false} activeDot={{ r: 3.5 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {!!stats.topContributors?.length && (
                <div className="mt-2.5 rounded-3xl border bg-card p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Top contributors · 30 days</p>
                  <ul className="mt-2 divide-y divide-border/60">
                    {stats.topContributors.map((c, i) => (
                      <li key={c.email} className="flex items-center gap-2.5 py-2">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-extrabold">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.name || c.email}</span>
                        <span className="shrink-0 text-xs font-extrabold tabular-nums text-muted-foreground">{c.count} item{c.count === 1 ? '' : 's'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="mt-2 rounded-3xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">Not enough department activity yet — check back after some contributions.</p>
          )}
        </section>
      )}

      {/* ── Tasks ────────────────────────────────────────────────── */}
      {tab === 'tasks' && (
        <section>
          <p className={sectionLabel}>Dish out tasks to your department</p>
          <div className="mt-2 rounded-3xl border bg-card p-4">
            <div className="space-y-2.5">
              <input value={taskTitle} onChange={e => setTaskTitle(e.target.value)} placeholder="Task title — e.g. Add COS 201 week 5 questions" className={inputCls} />
              <textarea value={taskDetails} onChange={e => setTaskDetails(e.target.value)} rows={2} placeholder="Details (optional) — what exactly needs doing, links, format…" className={inputCls + ' resize-none'} />
              <div className="grid gap-2.5 sm:grid-cols-3">
                <select value={taskCourse} onChange={e => setTaskCourse(e.target.value)} aria-label="Course" className={inputCls + ' appearance-none'}>
                  <option value="">General (no course)</option>
                  {courseOptions.map(code => <option key={code} value={code}>{code}</option>)}
                </select>
                <select value={taskAssignee} onChange={e => setTaskAssignee(e.target.value)} aria-label="Assign to" className={inputCls + ' appearance-none'}>
                  <option value="">Anyone in department</option>
                  {people.map(p => <option key={p.email} value={p.email}>{p.name || p.email}</option>)}
                </select>
                <input type="date" value={taskDue} onChange={e => setTaskDue(e.target.value)} aria-label="Due date" className={inputCls} />
              </div>
              <button type="button" disabled={!!busy || taskTitle.trim().length < 5}
                onClick={() => run('create-task', () =>
                  post({ action: 'create-task', title: taskTitle, details: taskDetails, courseCode: taskCourse || undefined, assigneeEmail: taskAssignee || undefined, dueAt: taskDue || undefined })
                    .then(() => { setTaskTitle(''); setTaskDetails(''); setTaskCourse(''); setTaskAssignee(''); setTaskDue('') }),
                  'Task dished out ✓')}
                className="inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: DEPT_COLOR }}>
                {busy === 'create-task' ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Assign task
              </button>
            </div>
          </div>

          <div className="mt-2.5 divide-y divide-border overflow-hidden rounded-3xl border bg-card">
            {tasks.map(t => {
              const mine = String(t.assigneeEmail || '').toLowerCase() === myEmail && !!myEmail
              const byMe = String(t.createdBy || '').toLowerCase() === myEmail && !!myEmail
              return (
                <div key={t.id} className="px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{t.title}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {[t.courseCode, t.assigneeEmail ? `for ${t.assigneeName || t.assigneeEmail}` : 'open to department', `by ${t.createdByName || 'organizer'}`, fmtDue(t.dueAt) ? `due ${fmtDue(t.dueAt)}` : null].filter(Boolean).join(' · ')}
                      </span>
                      {!!t.details && <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{t.details}</span>}
                    </span>
                    <span className={'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ' + (t.status === 'open' ? 'bg-emerald-500/15 text-emerald-600' : t.status === 'done' ? 'bg-sky-500/15 text-sky-600' : 'bg-muted text-muted-foreground')}>
                      {t.status === 'open' ? 'OPEN' : t.status === 'done' ? 'DONE' : 'CLOSED'}
                    </span>
                  </div>
                  {t.status === 'open' && (mine || byMe) && (
                    <div className="mt-2 flex gap-2">
                      {mine && (
                        <button type="button" disabled={!!busy}
                          onClick={() => run(`done-${t.id}`, () => post({ action: 'complete-task', id: t.id }), 'Task marked done ✓')}
                          className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold text-white transition hover:opacity-90 disabled:opacity-50" style={{ background: DEPT_COLOR }}>
                          {busy === `done-${t.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Mark done
                        </button>
                      )}
                      {byMe && (
                        <button type="button" disabled={!!busy}
                          onClick={() => run(`cancel-${t.id}`, () => post({ action: 'cancel-task', id: t.id }), 'Task closed ✓')}
                          className="inline-flex items-center gap-1 rounded-full border px-3.5 py-1.5 text-[11px] font-extrabold text-muted-foreground transition hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50">
                          {busy === `cancel-${t.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />} Close task
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {!tasks.length && <p className="px-4 py-8 text-center text-sm text-muted-foreground">No tasks yet — dish out the first one above.</p>}
          </div>
        </section>
      )}
    </div>
  )
}
