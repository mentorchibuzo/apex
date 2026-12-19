'use client'

// School Organizer workspace: the school front profile (banner, logo,
// name, tagline, bio), a 30-day activity graph (contributions, reviews,
// new members with trends vs the previous 30 days), and faculty /
// department management. Deliberately calm and minimal — three quiet
// sections, one column, lots of air. All mutations go through the
// organizer API (scope-checked server-side) and refresh the parent.

import { useEffect, useRef, useState } from 'react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  Building2, Check, GraduationCap, ImagePlus, Loader2, Minus, Pencil, Plus, Trash2, TrendingDown, TrendingUp,
} from 'lucide-react'
import { getToken } from '@/lib/auth'

const SCHOOL_COLOR = '#d97706'
const SERIES_COLORS = { contributions: '#10b981', reviews: '#0ea5e9', members: '#f59e0b' }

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

async function uploadImage(file, wide) {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('folder', 'gss-quiz/school')
  if (wide) fd.append('wide', '1')
  const t = getToken()
  const res = await fetch('/api/upload', { method: 'POST', headers: t ? { Authorization: `Bearer ${t}` } : {}, body: fd })
  const d = await res.json().catch(() => ({}))
  if (!res.ok || !d.url) throw new Error(d.error || 'Upload failed — try again')
  return d.url
}

function Trend({ cur, prev }) {
  if (!prev) return cur > 0
    ? <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-400">new</span>
    : <span className="text-[11px] font-semibold text-muted-foreground">—</span>
  const pct = Math.round(((cur - prev) / prev) * 100)
  if (pct === 0) return <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground"><Minus className="size-3" />steady</span>
  return pct > 0
    ? <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400"><TrendingUp className="size-3" />{pct}%</span>
    : <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-500"><TrendingDown className="size-3" />{Math.abs(pct)}%</span>
}

export function SchoolOrganizerWorkspace({ data, onChanged }) {
  const sp = data?.schoolProfile || {}
  const [name, setName] = useState(sp.name || '')
  const [tagline, setTagline] = useState(sp.tagline || '')
  const [bio, setBio] = useState(sp.bio || '')
  const [bannerUrl, setBannerUrl] = useState(sp.bannerUrl || '')
  const [imageUrl, setImageUrl] = useState(sp.imageUrl || '')
  const [tab, setTab] = useState('profile')
  const [metric, setMetric] = useState('overview')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [newFaculty, setNewFaculty] = useState('')
  const [deptDraft, setDeptDraft] = useState({})
  const [renameDraft, setRenameDraft] = useState({})
  const [confirmRemoveFaculty, setConfirmRemoveFaculty] = useState('')
  const bannerRef = useRef(null)
  const logoRef = useRef(null)

  // Activity stats load separately (server aggregation is slow) so the
  // workspace itself renders instantly; the graph fills in behind a
  // skeleton. Server caches the result for 60s.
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

  const faculties = data?.allFaculties || []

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
    action: 'set-school-profile',
    name, tagline, bio, bannerUrl, imageUrl, ...patch,
  }), 'School profile saved ✓')

  async function onPickImage(file, kind) {
    if (!file) return
    const key = kind === 'banner' ? 'banner-up' : 'logo-up'
    setBusy(key); setError('')
    try {
      const url = await uploadImage(file, kind === 'banner')
      if (kind === 'banner') {
        setBannerUrl(url)
        await post({ action: 'set-school-profile', name, tagline, bio, bannerUrl: url, imageUrl })
      } else {
        setImageUrl(url)
        await post({ action: 'set-school-profile', name, tagline, bio, bannerUrl, imageUrl: url })
      }
      setNotice(kind === 'banner' ? 'Banner updated ✓' : 'Logo updated ✓')
      onChanged?.()
    } catch (e) {
      setError(e.message || 'Upload failed')
    } finally {
      setBusy('')
    }
  }

  const chartKeys = metric === 'overview' ? ['contributions', 'reviews'] : [metric]
  const chartLabel = { contributions: 'Contributions', reviews: 'Reviews', members: 'New members' }

  return (
    <div className="mt-6 space-y-8">
      {!!notice && <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {!!error && <p className="text-xs font-semibold text-red-500">{error}</p>}

      {/* ── Tabs ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="School organizer sections">
        {[
          ['profile', 'Profile', Building2],
          ['activity', 'Activity', TrendingUp],
          ['faculties', 'Faculties & departments', GraduationCap],
        ].map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition-colors ' + (tab === key ? 'bg-foreground text-background' : 'border bg-card text-muted-foreground hover:text-foreground')}>
            <Icon className="size-3.5" />{label}
            {key === 'faculties' && <span className={'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ' + (tab === key ? 'bg-background/20 text-background' : 'bg-muted text-muted-foreground')}>{faculties.length}</span>}
          </button>
        ))}
      </div>

      {/* ── School front profile ─────────────────────────────────── */}
      {tab === 'profile' && (
      <section>
        <p className={sectionLabel}>School front profile</p>
        <div className="mt-2 overflow-hidden rounded-3xl border bg-card">
          <div className="relative h-44 bg-muted sm:h-56">
            {bannerUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-muted-foreground">
                <ImagePlus className="size-8 opacity-50" />
                <p className="text-xs font-semibold">No banner yet — upload one below</p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent px-4 pb-4 pt-14">
              <div className="flex items-end gap-3">
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageUrl} alt="" className="size-12 shrink-0 rounded-2xl border-2 border-white/80 object-cover sm:size-14" />
                ) : (
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl border-2 border-white/60 bg-white/15 text-lg font-extrabold text-white sm:size-14">
                    {(name || 'S').trim().charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-lg font-extrabold leading-tight text-white sm:text-2xl">{name.trim() || 'Your school'}</span>
                  <span className="block truncate text-xs font-medium text-white/80 sm:text-sm">{tagline.trim() || 'Your tagline will show here'}</span>
                </span>
              </div>
            </div>
            <button type="button" onClick={() => bannerRef.current?.click()} disabled={busy === 'banner-up'}
              className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur transition hover:bg-black/70 disabled:opacity-50">
              {busy === 'banner-up' ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
              {bannerUrl ? 'Change banner' : 'Add banner'}
            </button>
            <input ref={bannerRef} type="file" accept="image/*" className="hidden"
              onChange={e => { onPickImage(e.target.files?.[0], 'banner'); e.target.value = '' }} />
          </div>

          <div className="space-y-2.5 p-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input value={name} onChange={e => setName(e.target.value)} placeholder="School name" className={inputCls} />
              <input value={tagline} onChange={e => setTagline(e.target.value)} placeholder="Tagline — e.g. Knowledge & Service" className={inputCls} />
            </div>
            <textarea value={bio} onChange={e => setBio(e.target.value)} rows={3} placeholder="Short story about your school — programmes, values, life on campus…" className={inputCls + ' resize-none rounded-2xl'} />
            <div className="grid gap-2.5 sm:grid-cols-[1fr_auto_auto]">
              <input value={imageUrl} onChange={e => setImageUrl(e.target.value)} placeholder="Logo link (https://…) — or upload" inputMode="url" className={inputCls} />
              <button type="button" onClick={() => logoRef.current?.click()} disabled={busy === 'logo-up'}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-extrabold transition hover:bg-foreground/5 disabled:opacity-50">
                {busy === 'logo-up' ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} Upload logo
              </button>
              <input ref={logoRef} type="file" accept="image/*" className="hidden"
                onChange={e => { onPickImage(e.target.files?.[0], 'logo'); e.target.value = '' }} />
              <button type="button" onClick={() => saveProfile()} disabled={!!busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: SCHOOL_COLOR }}>
                {busy === 'profile' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save profile
              </button>
            </div>
            {bannerUrl && (
              <button type="button" className="text-[11px] font-bold text-red-500 hover:underline"
                onClick={run.bind(null, 'banner-rm', () => { setBannerUrl(''); return post({ action: 'set-school-profile', name, tagline, bio, bannerUrl: '', imageUrl }) }, 'Banner removed')}>
                Remove banner
              </button>
            )}
          </div>
        </div>
      </section>
      )}

      {/* ── Activity graph ───────────────────────────────────────── */}
      {tab === 'activity' && (
      <section>
        <p className={sectionLabel}>Activity · last 30 days</p>
        {statsLoading && !stats ? (
          <div className="mt-2 space-y-2.5" aria-busy="true">
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              {[0, 1, 2, 3].map(i => <div key={i} className="h-24 rounded-3xl border bg-muted/50 animate-pulse" />)}
            </div>
            <div className="h-72 rounded-3xl border bg-muted/50 animate-pulse" />
            <p className="px-1 text-[11px] text-muted-foreground">Crunching the last 60 days of contributions &amp; reviews…</p>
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
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Trend cur={s.cur} prev={s.prev} /> vs prior 30 days
                  </p>
                </div>
              ))}
              <div className="rounded-3xl border bg-card p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Active contributors</p>
                <p className="mt-1 text-2xl font-extrabold tabular-nums">{stats.activeContributors}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">created something this month</p>
              </div>
            </div>

            <div className="mt-2.5 rounded-3xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {[['overview', 'Overview'], ['contributions', 'Contributions'], ['reviews', 'Reviews'], ['members', 'New members']].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => setMetric(k)} aria-pressed={metric === k}
                    className={'rounded-full px-3 py-1.5 text-[11px] font-extrabold transition-colors ' + (metric === k ? 'bg-foreground text-background' : 'bg-muted/70 text-muted-foreground hover:text-foreground')}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-3 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.days} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
                    <defs>
                      {chartKeys.map(k => (
                        <linearGradient key={k} id={`school-${k}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={SERIES_COLORS[k]} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={SERIES_COLORS[k]} stopOpacity={0.02} />
                        </linearGradient>
                      ))}
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" strokeOpacity={0.08} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} interval={4} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} width={40} />
                    <Tooltip
                      contentStyle={{ borderRadius: 14, border: '1px solid rgba(128,128,128,0.25)', fontSize: 12, fontWeight: 700 }}
                      labelStyle={{ fontWeight: 800 }}
                      formatter={(v, k) => [v, chartLabel[k] || k]}
                    />
                    {chartKeys.map(k => (
                      <Area key={k} type="monotone" dataKey={k} stroke={SERIES_COLORS[k]} strokeWidth={2.5}
                        fill={`url(#school-${k})`} dot={false} activeDot={{ r: 3.5 }} />
                    ))}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        ) : (
          <p className="mt-2 rounded-3xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">Not enough activity data yet — check back after some contributions.</p>
        )}
      </section>
      )}

      {/* ── Faculties & departments ──────────────────────────────── */}
      {tab === 'faculties' && (
      <section>
        <p className={sectionLabel}>Faculties &amp; departments</p>
        <div className="mt-2 space-y-2.5">
          {faculties.map(f => {
            const draft = deptDraft[f.key] || { name: '', code: '' }
            const removing = confirmRemoveFaculty === f.key
            return (
              <div key={f.key} className="rounded-3xl border bg-card p-4">
                <div className="flex items-center gap-2">
                  <span className="relative min-w-0 flex-1">
                    <input
                      value={renameDraft[f.key] ?? f.name}
                      onChange={e => setRenameDraft(d => ({ ...d, [f.key]: e.target.value }))}
                      onBlur={() => {
                        const v = (renameDraft[f.key] || '').trim()
                        if (v && v !== f.name) run(`rename-${f.key}`, () => post({ action: 'rename-faculty', facultyKey: f.key, name: v }), 'Faculty renamed ✓')
                      }}
                      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                      aria-label={`Rename ${f.name}`}
                      className="w-full rounded-full bg-transparent py-1 pl-3 pr-8 text-sm font-extrabold outline-none transition hover:bg-muted/60 focus:bg-muted/70"
                    />
                    <Pencil className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">{f.departments.length} dept{f.departments.length === 1 ? '' : 's'}</span>
                  {removing ? (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <button type="button" disabled={!!busy}
                        onClick={() => run(`rmfac-${f.key}`, () => post({ action: 'remove-faculty', facultyKey: f.key }).then(() => setConfirmRemoveFaculty('')), 'Faculty removed ✓')}
                        className="rounded-full bg-red-500 px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-50">Remove</button>
                      <button type="button" onClick={() => setConfirmRemoveFaculty('')} className="rounded-full border px-3 py-1.5 text-[11px] font-extrabold">Keep</button>
                    </span>
                  ) : (
                    <button type="button" aria-label={`Remove ${f.name}`} title="Remove faculty" onClick={() => setConfirmRemoveFaculty(f.key)}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500">
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>

                {f.departments.length > 0 && (
                  <ul className="mt-2 divide-y divide-border/60">
                    {f.departments.map(d => (
                      <li key={d.code} className="flex items-center gap-2 py-2">
                        <span className="min-w-0 flex-1 truncate text-sm"><span className="font-extrabold">{d.code}</span> <span className="text-muted-foreground">{d.name}</span></span>
                        <button type="button" aria-label={`Remove ${d.name}`} disabled={!!busy}
                          onClick={() => run(`rmdept-${f.key}-${d.code}`, () => post({ action: 'remove-faculty-department', facultyKey: f.key, code: d.code }), `${d.code} removed ✓`)}
                          className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50">
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_110px_auto]">
                  <input value={draft.name} onChange={e => setDeptDraft(d => ({ ...d, [f.key]: { ...draft, name: e.target.value } }))}
                    placeholder="Department name (e.g. Agriculture)" className={inputCls} />
                  <input value={draft.code} onChange={e => setDeptDraft(d => ({ ...d, [f.key]: { ...draft, code: e.target.value } }))}
                    placeholder="Code (AGR)" className={inputCls} />
                  <button type="button"
                    disabled={!!busy || draft.name.trim().length < 3 || draft.code.trim().length < 2}
                    onClick={() => run(`adddept-${f.key}`, () =>
                      post({ action: 'add-faculty-department', facultyKey: f.key, code: draft.code, name: draft.name })
                        .then(() => setDeptDraft(d => ({ ...d, [f.key]: { name: '', code: '' } }))),
                      'Department added ✓')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: SCHOOL_COLOR }}>
                    {busy === `adddept-${f.key}` ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add
                  </button>
                </div>
              </div>
            )
          })}

          <div className="flex gap-2 rounded-3xl border border-dashed bg-transparent p-4">
            <input value={newFaculty} onChange={e => setNewFaculty(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && newFaculty.trim().length >= 3) e.currentTarget.blur() }}
              placeholder="New faculty name (e.g. Faculty of Agriculture)" className={inputCls + ' min-w-0 flex-1'} />
            <button type="button" disabled={!!busy || newFaculty.trim().length < 3}
              onClick={() => run('addfac', () =>
                post({ action: 'add-faculty', facultyKey: newFaculty, name: newFaculty }).then(() => setNewFaculty('')),
                'Faculty added ✓')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: SCHOOL_COLOR }}>
              {busy === 'addfac' ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add faculty
            </button>
          </div>
          <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
            Removing a faculty only ungroups its departments — existing courses and content are untouched. Faculty organizers are assigned per faculty by admins.
          </p>
        </div>
      </section>
      )}
    </div>
  )
}
