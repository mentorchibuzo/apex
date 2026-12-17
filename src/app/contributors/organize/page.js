'use client'

// Organizer console (Level / Department / Faculty / School organizers):
// audit every course in your scope topic by topic, add/remove/edit
// courses and curriculum, and manage + message the people under you.
// Scope is enforced server-side (/api/contributors/organize).

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, Check, Loader2, MessageSquare, Pencil, Plus, Search, Send, ShieldCheck, Trash2, X,
} from 'lucide-react'
import { getUser, getToken } from '@/lib/auth'

const TIER_COLORS = { level: '#4f46e5', dept: '#7c3aed', faculty: '#e11d48', school: '#d97706' }
const TIER_LABELS = { level: 'Level Organizer', dept: 'Department Organizer', faculty: 'Faculty Organizer', school: 'School Organizer' }

function authHeaders() {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
  return d
}

const inputCls = 'w-full rounded-full border border-transparent bg-muted/70 px-4 py-2.5 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const iconBtn = 'flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'

export default function OrganizePage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [data, setData] = useState(null)
  const [courseQ, setCourseQ] = useState('')
  const [newCode, setNewCode] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newTopic, setNewTopic] = useState({})
  const [editTopic, setEditTopic] = useState({})
  const [renameCourse, setRenameCourse] = useState({})
  const [confirmRemove, setConfirmRemove] = useState('')
  const [msgFor, setMsgFor] = useState('')
  const [msgText, setMsgText] = useState('')
  const [slotsDraft, setSlotsDraft] = useState({})
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (data?.slots) {
      const d = {}
      data.slots.forEach(s => { d[s.tier] = s.slots })
      setSlotsDraft(d)
    }
  }, [data])

  useEffect(() => {
    const u = getUser()
    setReady(true)
    if (!u?.token) {
      router.replace(`/auth?next=${encodeURIComponent('/contributors/organize')}`)
      return
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router])

  async function load() {
    setLoading(true)
    try {
      const d = await api('/api/contributors/organize')
      setData(d)
      setDenied(false)
      setError('')
    } catch (e) {
      if (/Organizers only/i.test(e.message)) setDenied(true)
      else setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function act(key, body, okMsg) {
    if (busy) return
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await api('/api/contributors/organize', { method: 'POST', body: JSON.stringify(body) })
      setNotice(okMsg)
      setConfirmRemove('')
      setMsgFor('')
      setMsgText('')
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  const outer = 'mx-auto min-h-dvh w-full max-w-2xl px-3 pb-24 pt-5 sm:px-4 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8'
  const backRow = (
    <div className="flex items-center gap-2">
      <Link href="/contributors" aria-label="Back to contributors" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
        <ArrowLeft className="size-4" />
      </Link>
      <p className="text-sm font-bold">Organizer console</p>
      {!!data?.tierLabel && (
        <span className="ml-auto rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white" style={{ background: TIER_COLORS[data.tier] || '#d97706' }}>{data.tierLabel}</span>
      )}
    </div>
  )

  if (!ready) return <div className={outer}><div className="page-enter mx-auto w-full max-w-2xl">{backRow}</div></div>

  if (denied) {
    return (
      <div className={outer}>
        <div className="page-enter mx-auto w-full max-w-2xl">
          {backRow}
          <section className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ShieldCheck className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-extrabold">Organizers only</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                The console unlocks at Level Organizer (150+ pts, or an organizer role from an admin). Keep contributing and reviewing to climb.
              </p>
            </div>
            <Link href="/apex-go" className="shrink-0 rounded-full bg-[#ff7a3d] px-4 py-2 text-xs font-extrabold text-white transition-all hover:opacity-90">See the ladder</Link>
          </section>
        </div>
      </div>
    )
  }

  const courses = (data?.courses || []).filter(c => {
    const n = courseQ.trim().toLowerCase()
    return !n || c.code.toLowerCase().includes(n) || c.title.toLowerCase().includes(n)
  })
  const tierColor = TIER_COLORS[data?.tier] || '#d97706'

  return (
    <div className={outer}>
      <div className="page-enter mx-auto w-full max-w-2xl">
        {backRow}

        {loading ? (
          <div className="mt-6 space-y-3" aria-hidden="true">
            <div className="h-10 w-72 max-w-full animate-pulse rounded-full bg-muted" />
            {[1, 2, 3].map(i => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted" />)}
          </div>
        ) : (
          <>
            <p className="mt-4 text-sm text-muted-foreground">
              <span className="font-extrabold text-foreground">{data?.scopeLabel}</span> · {courses.length} course{courses.length === 1 ? '' : 's'} · {data?.myPoints} pts
            </p>
            {!!error && <p className="mt-3 text-xs font-semibold text-red-500">{error}</p>}
            {!!notice && <p className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>}

            {data?.canAddCourse && (
              <section className="mt-4 rounded-3xl border bg-card p-4">
                <p className="text-sm font-extrabold">Add a course</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-[130px_1fr_auto]">
                  <input value={newCode} onChange={e => setNewCode(e.target.value)} placeholder="COS 204" className={inputCls} />
                  <input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Course title" className={inputCls} />
                  <button onClick={() => act('add-course', { action: 'add-course', code: newCode, title: newTitle }, 'Course added ✓')}
                    disabled={!!busy || newCode.trim().length < 5 || newTitle.trim().length < 3}
                    className="flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: tierColor }}>
                    {busy === 'add-course' ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add
                  </button>
                </div>
              </section>
            )}

            {!!data?.manageable?.length && (
              <section className="mt-4 rounded-3xl border bg-card p-4">
                <p className="text-sm font-extrabold">Slots for levels below you</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Reviewers are unlimited. Organizer tiers are capped — raise a cap to make room for more people below you. Standard minimums are always guaranteed.
                </p>
                <div className="mt-3 space-y-2.5">
                  {data.slots.filter(s => data.manageable.includes(s.tier)).map(s => (
                    <div key={s.tier} className="flex items-center gap-3">
                      <span className="w-36 shrink-0 text-sm font-bold">{TIER_LABELS[s.tier]}</span>
                      <span className="text-xs font-semibold text-muted-foreground">{s.holders} / {s.slots} filled · min {s.min}</span>
                      <input type="number" min={s.min} max={999} value={slotsDraft[s.tier] ?? s.slots}
                        onChange={e => setSlotsDraft(prev => ({ ...prev, [s.tier]: e.target.value }))}
                        aria-label={`${TIER_LABELS[s.tier]} slots`}
                        className="ml-auto w-24 rounded-full border border-transparent bg-muted/70 px-3 py-2 text-sm font-bold outline-none focus:border-primary/40 focus:bg-card" />
                    </div>
                  ))}
                </div>
                <button onClick={() => act('slots', { action: 'set-slots', slots: slotsDraft }, 'Slots updated ✓')}
                  disabled={!!busy}
                  className="mt-3 rounded-full px-5 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: tierColor }}>
                  {busy === 'slots' ? <Loader2 className="size-4 animate-spin" /> : 'Save slots'}
                </button>
              </section>
            )}

            <label className="relative mt-5 block">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={courseQ} onChange={e => setCourseQ(e.target.value)} placeholder="Search your courses…" className={inputCls + ' pl-10'} />
            </label>

            <div className="mt-4 space-y-3">
              {courses.map(c => (
                <section key={c.code} className="rounded-3xl border bg-card p-4">
                  <div className="flex items-center gap-2.5">
                    <span className="size-3 shrink-0 rounded-full" style={{ background: c.color || '#999' }} />
                    <div className="min-w-0 flex-1">
                      {renameCourse[c.code] !== undefined ? (
                        <div className="flex items-center gap-1.5">
                          <input autoFocus value={renameCourse[c.code]} onChange={e => setRenameCourse(prev => ({ ...prev, [c.code]: e.target.value }))} className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1 text-sm font-semibold outline-none focus:border-primary/40" />
                          <button aria-label="Save title" onClick={() => act('rename-' + c.code, { action: 'rename-course', code: c.code, title: renameCourse[c.code] }, 'Course renamed ✓')} className={iconBtn}><Check className="size-4 text-emerald-600" /></button>
                          <button aria-label="Cancel rename" onClick={() => setRenameCourse(prev => ({ ...prev, [c.code]: undefined }))} className={iconBtn}><X className="size-4" /></button>
                        </div>
                      ) : (
                        <p className="truncate text-sm"><span className="font-extrabold">{c.code}</span> <span className="text-muted-foreground">{c.title}</span></p>
                      )}
                      <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">
                        {c.counts.questions} questions · {c.counts.materials} uploads · {c.counts.readings} notes · {c.topics.length} topics
                      </p>
                    </div>
                    {renameCourse[c.code] === undefined && (
                      <button aria-label={`Rename ${c.code}`} onClick={() => setRenameCourse(prev => ({ ...prev, [c.code]: c.title }))} className={iconBtn}><Pencil className="size-4" /></button>
                    )}
                    {confirmRemove === c.code ? (
                      <span className="flex shrink-0 items-center gap-1">
                        <button onClick={() => act('remove-' + c.code, { action: 'remove-course', code: c.code }, `${c.code} removed ✓`)} disabled={!!busy} className="rounded-full bg-red-600 px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-50">Remove</button>
                        <button onClick={() => setConfirmRemove('')} className={iconBtn}><X className="size-4" /></button>
                      </span>
                    ) : (
                      <button aria-label={`Remove ${c.code}`} onClick={() => setConfirmRemove(c.code)} className={iconBtn + ' hover:bg-red-500/10 hover:text-red-500'}><Trash2 className="size-4" /></button>
                    )}
                  </div>

                  <ul className="mt-3 divide-y divide-border">
                    {c.topics.map(t => (
                      <li key={t.id} className="flex items-center gap-2 py-2">
                        {editTopic[t.id] !== undefined ? (
                          <>
                            <input autoFocus value={editTopic[t.id]} onChange={e => setEditTopic(prev => ({ ...prev, [t.id]: e.target.value }))} className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1 text-sm outline-none focus:border-primary/40" />
                            <button aria-label="Save topic" onClick={() => act('topic-' + t.id, { action: 'rename-topic', topicId: t.id, title: editTopic[t.id] }, 'Topic renamed ✓')} className={iconBtn}><Check className="size-4 text-emerald-600" /></button>
                            <button aria-label="Cancel edit" onClick={() => setEditTopic(prev => ({ ...prev, [t.id]: undefined }))} className={iconBtn}><X className="size-4" /></button>
                          </>
                        ) : (
                          <>
                            <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                            {t.empty
                              ? <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-400">EMPTY</span>
                              : <Check className="size-4 shrink-0 text-emerald-600" />}
                            <button aria-label={`Rename topic ${t.title}`} onClick={() => setEditTopic(prev => ({ ...prev, [t.id]: t.title }))} className={iconBtn}><Pencil className="size-3.5" /></button>
                            <button aria-label={`Remove topic ${t.title}`} onClick={() => act('deltopic-' + t.id, { action: 'remove-topic', topicId: t.id }, 'Topic removed ✓')} disabled={!!busy} className={iconBtn + ' hover:bg-red-500/10 hover:text-red-500'}><Trash2 className="size-3.5" /></button>
                          </>
                        )}
                      </li>
                    ))}
                    {!c.topics.length && <li className="py-2 text-xs text-muted-foreground">No topics yet — add the first one below.</li>}
                  </ul>

                  <div className="mt-2 flex gap-2">
                    <input value={newTopic[c.code] || ''} onChange={e => setNewTopic(prev => ({ ...prev, [c.code]: e.target.value }))}
                      placeholder="New topic title…" className={inputCls + ' min-w-0 flex-1'} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); act('addtopic-' + c.code, { action: 'add-topic', code: c.code, title: newTopic[c.code] || '' }, 'Topic added ✓') } }} />
                    <button onClick={() => act('addtopic-' + c.code, { action: 'add-topic', code: c.code, title: newTopic[c.code] || '' }, 'Topic added ✓')}
                      disabled={!!busy || (newTopic[c.code] || '').trim().length < 3}
                      className="flex shrink-0 items-center gap-1 rounded-full border px-4 text-xs font-extrabold transition-colors hover:bg-muted disabled:opacity-50">
                      <Plus className="size-3.5" /> Topic
                    </button>
                  </div>
                </section>
              ))}
              {!courses.length && <p className="rounded-3xl border border-dashed p-8 text-center text-sm text-muted-foreground">No courses in your scope yet.</p>}
            </div>

            <section className="mt-8">
              <h2 className="text-base font-extrabold tracking-tight">People under you</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Contributors &amp; reviewers in your scope. Send a message — it lands in their inbox.</p>
              <div className="mt-3 divide-y divide-border rounded-3xl border bg-card">
                {(data?.people || []).map(p => (
                  <div key={p.email} className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-extrabold">{String(p.name || p.email).trim().charAt(0).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{p.name || p.email}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{[p.department, p.level, p.email].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span style={p.tier ? { background: TIER_COLORS[p.tier] } : undefined} className={'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ' + (p.tier ? 'text-white' : (p.admin || p.role === 'official' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-sky-500/10 text-sky-600'))}>
                        {p.tier ? TIER_LABELS[p.tier] : (p.admin || p.role === 'official' ? 'Reviewer' : 'Contributor')}
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-extrabold tabular-nums">{p.points}</span>
                        <span className="block text-[10px] font-semibold text-muted-foreground">pts</span>
                      </span>
                      <button aria-label={`Message ${p.name || p.email}`} onClick={() => { setMsgFor(msgFor === p.email ? '' : p.email); setMsgText('') }} className="flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors hover:bg-muted">
                        <MessageSquare className="size-4" />
                      </button>
                    </div>
                    {msgFor === p.email && (
                      <div className="mt-3 flex gap-2">
                        <input autoFocus value={msgText} onChange={e => setMsgText(e.target.value)} placeholder="Write a message…"
                          className={inputCls + ' min-w-0 flex-1'} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); act('msg-' + p.email, { action: 'message', email: p.email, message: msgText }, 'Message sent ✓') } }} />
                        <button onClick={() => act('msg-' + p.email, { action: 'message', email: p.email, message: msgText }, 'Message sent ✓')}
                          disabled={!!busy || msgText.trim().length < 3}
                          className="flex shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold text-white transition-all hover:opacity-90 disabled:opacity-50" style={{ background: tierColor }}>
                          {busy === 'msg-' + p.email ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Send
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {!(data?.people || []).length && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No contributors or reviewers in your scope yet.</p>}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  )
}
