'use client'

// Organizer console body (Level / Department / Faculty / School heads),
// rendered inline on /contributors for organizer tiers. Built for the
// manager on a phone: courses are compact accordion rows (tap to expand
// its topics), filters are in the URL (level / gaps / search), every
// course has a shareable link (?tier=…&course=…) that opens the console
// on that exact course for someone else in the level, and management
// (slots, faculty departments, school identity) + people are collapsed
// sections instead of one endless dump. Scope enforced server-side.

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import {
  Check, ChevronDown, Link2, Loader2, MessageSquare, Pencil, Plus, RotateCcw, Search, Send, ShieldCheck, Trash2, X,
} from 'lucide-react'
import { getToken } from '@/lib/auth'
import { AuthorAvatar } from '@/components/AuthorChip'

const TIER_COLORS = { level: '#4f46e5', dept: '#7c3aed', faculty: '#e11d48', school: '#d97706' }
const TIER_LABELS = { level: 'Level Organizer', dept: 'Department Organizer', faculty: 'Faculty Organizer', school: 'School Organizer' }

function authHeaders() {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

async function api(path, opts = {}) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), 20000)
  let res
  try {
    res = await fetch(path, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) }, signal: c.signal })
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('Taking too long to load — tap Retry.')
    throw e
  } finally { clearTimeout(t) }
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
  return d
}

const inputCls = 'w-full rounded-full border border-transparent bg-muted/70 px-4 py-2.5 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const iconBtn = 'flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
const digitOf = (code) => String(code || '').match(/\d/)?.[0] || ''

// URL is the console's state (filters + open course) so a manager can
// share a link like /contributors?tier=level&course=COS%20204 and the
// next person in the level lands on that exact course, expanded.
function syncUrl(patch) {
  try {
    const qs = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(patch)) {
      if (v) qs.set(k, v); else qs.delete(k)
    }
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${qs.toString()}`)
  } catch {}
}

export function OrganizerConsole({ embedded = false }) {
  const [loading, setLoading] = useState(true)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [data, setData] = useState(null)
  const [courseQ, setCourseQ] = useState('')
  const [levelFilter, setLevelFilter] = useState('all')
  const [gapFilter, setGapFilter] = useState('all') // all | empty | complete
  const [openCourse, setOpenCourse] = useState(null)
  const [mgmtOpen, setMgmtOpen] = useState(false)
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [copiedCode, setCopiedCode] = useState('')
  const [newCode, setNewCode] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newTopic, setNewTopic] = useState({})
  const [editTopic, setEditTopic] = useState({})
  const [renameCourse, setRenameCourse] = useState({})
  const [confirmRemove, setConfirmRemove] = useState('')
  const [msgFor, setMsgFor] = useState('')
  const [msgText, setMsgText] = useState('')
  const [slotsDraft, setSlotsDraft] = useState({})
  const [deptName, setDeptName] = useState('')
  const [deptCode, setDeptCode] = useState('')
  const [schoolName, setSchoolName] = useState('')
  const [schoolImage, setSchoolImage] = useState('')
  const [busy, setBusy] = useState('')
  const urlSeeded = useRef(false)

  // Seed filters from the URL once (shared links), then keep URL in sync.
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      const course = sp.get('course')
      const lvl = sp.get('level')
      const q = sp.get('q')
      if (course) setOpenCourse(course)
      if (lvl && /^\d$/.test(lvl)) setLevelFilter(lvl)
      else if (course) { const d = digitOf(course); if (d) setLevelFilter(d) }
      if (q) setCourseQ(q)
      urlSeeded.current = true
    } catch { urlSeeded.current = true }
  }, [])

  // Scroll the deep-linked course into view once data arrives.
  useEffect(() => {
    if (!data || !openCourse) return
    const el = document.getElementById(`org-course-${openCourse.replace(/\s+/g, '')}`)
    if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  useEffect(() => {
    if (data?.slots) {
      const d = {}
      data.slots.forEach(s => { d[s.tier] = s.slots })
      setSlotsDraft(d)
    }
    if (data?.schoolProfile) {
      setSchoolName(data.schoolProfile.name || '')
      setSchoolImage(data.schoolProfile.imageUrl || '')
    }
  }, [data])

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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

  async function act(key, body, okMsg, pendingMsg) {
    if (busy) return
    setBusy(key)
    setError('')
    setNotice('')
    try {
      const d = await api('/api/contributors/organize', { method: 'POST', body: JSON.stringify(body) })
      setNotice(d.pending && pendingMsg ? pendingMsg : okMsg)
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

  function toggleCourse(code) {
    setOpenCourse(prev => {
      const next = prev === code ? null : code
      syncUrl({ course: next })
      return next
    })
  }

  function pickLevel(l) {
    setLevelFilter(l)
    syncUrl({ level: l === 'all' ? '' : l })
  }

  function pickQuery(v) {
    setCourseQ(v)
    syncUrl({ q: v.trim() })
  }

  function shareCourse(code) {
    const tier = data?.tier || 'level'
    const url = `${window.location.origin}/contributors?tier=${tier}&course=${encodeURIComponent(code)}`
    const done = () => {
      setCopiedCode(code)
      setNotice(`Link copied for ${code} — anyone in this level opens the console on it.`)
      setTimeout(() => setCopiedCode(''), 2000)
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(() => setNotice(url))
    } else {
      setNotice(url)
    }
  }

  if (loading) {
    return (
      <div className="mt-4 space-y-3" aria-hidden="true">
        <div className="h-10 w-72 max-w-full animate-pulse rounded-full bg-muted" />
        {[1, 2, 3].map(i => <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />)}
      </div>
    )
  }

  if (denied) {
    return (
      <section className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed bg-card p-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ShieldCheck className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-extrabold">Organizers only</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            The console unlocks at Level Organizer (150+ pts, or an organizer role from an admin). Keep contributing and reviewing to climb.
          </p>
        </div>
        <Link href="/apex-go" className="shrink-0 rounded-full bg-[#ff7a3d] px-4 py-2 text-xs font-extrabold text-white transition-all hover:opacity-90">See the ladder</Link>
      </section>
    )
  }

  const allCourses = data?.courses || []
  const levelOptions = [...new Set(allCourses.map(c => digitOf(c.code)).filter(Boolean))].sort()
  const emptyTopicCount = allCourses.reduce((n, c) => n + c.topics.filter(t => t.empty).length, 0)
  const courses = allCourses.filter(c => {
    const n = courseQ.trim().toLowerCase()
    const searchOk = !n || c.code.toLowerCase().includes(n) || c.title.toLowerCase().includes(n)
    const levelOk = levelFilter === 'all' || digitOf(c.code) === levelFilter
    const hasEmpty = c.topics.some(t => t.empty)
    const gapOk = gapFilter === 'all' || (gapFilter === 'empty' ? hasEmpty : !hasEmpty)
    return searchOk && levelOk && gapOk
  })
  const tierColor = TIER_COLORS[data?.tier] || '#d97706'
  const hasMgmt = !!data?.canAddCourse || !!data?.manageable?.length || data?.tier === 'faculty' || data?.tier === 'school'

  const gapChip = (keyName, label) => (
    <button key={keyName} type="button" onClick={() => setGapFilter(keyName)}
      className={'rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-colors ' + (gapFilter === keyName ? 'bg-foreground text-background' : 'border bg-card text-muted-foreground hover:text-foreground')}>
      {label}
    </button>
  )

  return (
    <div>
      <p className="mt-4 text-sm text-muted-foreground">
        <span className="font-extrabold text-foreground">{data?.scopeLabel}</span> · {allCourses.length} course{allCourses.length === 1 ? '' : 's'} · {data?.myPoints} pts
      </p>
      {!!data && !data.canEditTopics && (
        <p className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-400">Set your school in your profile — topic edits are scoped to your university.</p>
      )}
      {!!data?.pendingEdits && (
        <p className="mt-2 text-xs font-semibold text-muted-foreground">{data.pendingEdits} topic edit{data.pendingEdits === 1 ? '' : 's'} waiting for a university reviewer to approve.</p>
      )}

      {!!error && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold text-red-500">{error}</p>
          {!data && (
            <button type="button" onClick={load} disabled={loading} className="rounded-full border px-3 py-1 text-[11px] font-extrabold transition-colors hover:bg-muted disabled:opacity-50">
              {loading ? 'Retrying…' : 'Retry'}
            </button>
          )}
        </div>
      )}
      {!!notice && <p className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>}

      {/* ── Courses ─────────────────────────────────────────────────── */}
      <div className="mt-4 flex items-center justify-between gap-2 px-1">
        <p className="text-sm text-muted-foreground">
          <span className="font-extrabold text-foreground">{courses.length}</span> of {allCourses.length} courses
          {emptyTopicCount > 0 && <span> · {emptyTopicCount} empty topic{emptyTopicCount === 1 ? '' : 's'}</span>}
        </p>
        {data?.tierLabel && (
          <span className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white" style={{ background: tierColor }}>{data.tierLabel}</span>
        )}
      </div>

      {levelOptions.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter courses by level">
          {['all', ...levelOptions].map(l => (
            <button key={l} type="button" role="tab" aria-selected={levelFilter === l} onClick={() => pickLevel(l)}
              className={'rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-colors ' + (levelFilter === l ? 'bg-foreground text-background' : 'border bg-card text-muted-foreground hover:text-foreground')}>
              {l === 'all' ? 'All levels' : `${l}00 level`}
            </button>
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter courses by gaps">
        {gapChip('all', 'All courses')}
        {gapChip('empty', 'Has empty topics')}
        {gapChip('complete', 'Complete')}
      </div>

      <label className="relative mt-3 block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={courseQ} onChange={e => pickQuery(e.target.value)} placeholder="Search code or title…" className={inputCls + ' pl-10'} />
      </label>

      <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border bg-card">
        {courses.map(c => {
          const open = openCourse === c.code
          const empties = c.topics.filter(t => t.empty).length
          return (
            <section key={c.code} id={`org-course-${c.code.replace(/\s+/g, '')}`} className="scroll-mt-20">
              <div className="flex items-center gap-1.5 px-3 py-2.5">
                <button type="button" onClick={() => toggleCourse(c.code)} aria-expanded={open}
                  className="flex min-w-0 flex-1 items-center gap-2.5 py-0.5 text-left">
                  <span className="size-3 shrink-0 rounded-full" style={{ background: c.color || '#999' }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm"><span className="font-extrabold">{c.code}</span> <span className="text-muted-foreground">{c.title}</span></span>
                    <span className="mt-0.5 block truncate text-[11px] font-semibold text-muted-foreground">
                      {c.counts.questions} questions · {c.counts.materials} uploads · {c.counts.readings} notes · {c.topics.length} topics
                    </span>
                  </span>
                  {empties > 0
                    ? <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-400">{empties} EMPTY</span>
                    : <Check className="size-4 shrink-0 text-emerald-600" />}
                  <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                <button type="button" aria-label={`Copy share link for ${c.code}`} title="Copy link to this course" onClick={() => shareCourse(c.code)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                  {copiedCode === c.code ? <Check className="size-4 text-emerald-600" /> : <Link2 className="size-4" />}
                </button>
              </div>

              {open && (
                <div className="border-t border-border/60 px-4 pb-4 pt-2">
                  <div className="flex items-center gap-1.5 py-1.5">
                    {renameCourse[c.code] !== undefined ? (
                      <>
                        <input autoFocus value={renameCourse[c.code]} onChange={e => setRenameCourse(prev => ({ ...prev, [c.code]: e.target.value }))} className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1.5 text-sm font-semibold outline-none focus:border-primary/40" />
                        <button aria-label="Save title" onClick={() => act('rename-' + c.code, { action: 'rename-course', code: c.code, title: renameCourse[c.code] }, 'Course renamed ✓')} className={iconBtn}><Check className="size-4 text-emerald-600" /></button>
                        <button aria-label="Cancel rename" onClick={() => setRenameCourse(prev => ({ ...prev, [c.code]: undefined }))} className={iconBtn}><X className="size-4" /></button>
                      </>
                    ) : (
                      <>
                        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Rename this course</p>
                        <button aria-label={`Rename ${c.code}`} onClick={() => setRenameCourse(prev => ({ ...prev, [c.code]: c.title }))} className={iconBtn}><Pencil className="size-4" /></button>
                      </>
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

                  <ul className="divide-y divide-border">
                    {c.topics.map(t => (
                      <li key={t.id} className="flex items-center gap-2 py-2">
                        {editTopic[t.id] !== undefined ? (
                          <>
                            <input autoFocus value={editTopic[t.id]} onChange={e => setEditTopic(prev => ({ ...prev, [t.id]: e.target.value }))} className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary/40" />
                            <button aria-label="Save topic" onClick={() => act('topic-' + t.id, { action: 'rename-topic', topicId: t.id, title: editTopic[t.id] }, 'Topic renamed ✓', 'Rename sent for university review ✓')} className={iconBtn}><Check className="size-4 text-emerald-600" /></button>
                            <button aria-label="Cancel edit" onClick={() => setEditTopic(prev => ({ ...prev, [t.id]: undefined }))} className={iconBtn}><X className="size-4" /></button>
                          </>
                        ) : (
                          <>
                            <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                            {t.pendingOnly
                              ? <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-400">Pending approval</span>
                              : t.pendingDeleted
                                ? <span className="shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-extrabold text-red-600 dark:text-red-400" title="Removal proposed — a reviewer must approve it">Removal pending</span>
                                : t.pendingTitle
                                  ? <span className="max-w-[45%] shrink-0 truncate rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-400" title={`Proposed: ${t.pendingTitle}`}>Pending: “{t.pendingTitle}”</span>
                                  : t.overlay === 'approved'
                                    ? <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold text-muted-foreground" title="This university's version — everyone else sees the universal topic">Your university</span>
                                    : t.empty
                                      ? <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-400">EMPTY</span>
                                      : <Check className="size-4 shrink-0 text-emerald-600" />}
                            {(t.overlay || t.pendingTitle || t.pendingDeleted || t.pendingOnly) && (
                              <button aria-label={`Reset ${t.title} to the universal version`} title="Reset to universal" onClick={() => act('resettopic-' + t.id, { action: 'reset-topic', topicId: t.id }, 'Reset to universal ✓')} disabled={!!busy} className={iconBtn}><RotateCcw className="size-3.5" /></button>
                            )}
                            <button aria-label={`Rename topic ${t.title}`} onClick={() => setEditTopic(prev => ({ ...prev, [t.id]: t.title }))} className={iconBtn}><Pencil className="size-3.5" /></button>
                            <button aria-label={`Remove topic ${t.title}`} onClick={() => act('deltopic-' + t.id, { action: 'remove-topic', topicId: t.id }, 'Topic removed ✓', 'Removal sent for university review ✓')} disabled={!!busy} className={iconBtn + ' hover:bg-red-500/10 hover:text-red-500'}><Trash2 className="size-3.5" /></button>
                          </>
                        )}
                      </li>
                    ))}
                    {!c.topics.length && <li className="py-2 text-xs text-muted-foreground">No topics yet — add the first one below.</li>}
                  </ul>

                  <div className="mt-2 flex gap-2">
                    <input value={newTopic[c.code] || ''} onChange={e => setNewTopic(prev => ({ ...prev, [c.code]: e.target.value }))}
                      placeholder="New topic title…" className={inputCls + ' min-w-0 flex-1'} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); act('addtopic-' + c.code, { action: 'add-topic', code: c.code, title: newTopic[c.code] || '' }, 'Topic added ✓', 'Topic sent for university review ✓') } }} />
                    <button onClick={() => act('addtopic-' + c.code, { action: 'add-topic', code: c.code, title: newTopic[c.code] || '' }, 'Topic added ✓', 'Topic sent for university review ✓')}
                      disabled={!!busy || (newTopic[c.code] || '').trim().length < 3}
                      className="flex shrink-0 items-center gap-1 rounded-full border px-4 text-xs font-extrabold transition-colors hover:bg-muted disabled:opacity-50">
                      <Plus className="size-3.5" /> Topic
                    </button>
                  </div>
                </div>
              )}
            </section>
          )
        })}
        {!courses.length && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {gapFilter === 'empty' ? 'No courses with empty topics in this view ✓'
              : levelFilter !== 'all' ? `No courses at ${levelFilter}00 level in your scope yet.`
              : 'No courses in your scope yet.'}
          </p>
        )}
      </div>

      {/* ── Management (collapsed by default) ───────────────────────── */}
      {hasMgmt && (
        <section className="mt-6">
          <button type="button" onClick={() => setMgmtOpen(v => !v)} aria-expanded={mgmtOpen}
            className="flex w-full items-center gap-2 px-1 py-1 text-left">
            <span className="flex-1 text-base font-extrabold tracking-tight">Management</span>
            <span className="text-xs font-semibold text-muted-foreground">slots · departments · school</span>
            <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${mgmtOpen ? 'rotate-180' : ''}`} />
          </button>

          {mgmtOpen && (
            <>
              {data?.canAddCourse && (
                <section className="mt-3 rounded-3xl border bg-card p-4">
                  <p className="text-sm font-extrabold">Add a course</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">The level comes from the code — e.g. COS 204 joins 200 level.</p>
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
                <section className="mt-3 rounded-3xl border bg-card p-4">
                  <p className="text-sm font-extrabold">Slots for levels below you</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Reviewers are unlimited. Organizer tiers are capped — raise a cap to make room for more people below you. Standard minimums are always guaranteed.
                  </p>
                  <div className="mt-3 space-y-3">
                    {data.slots.filter(s => data.manageable.includes(s.tier)).map(s => (
                      <div key={s.tier} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <span className="text-sm font-bold">{TIER_LABELS[s.tier]}</span>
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

              {data.tier === 'faculty' && (
                <section className="mt-3 rounded-3xl border bg-card p-4">
                  <p className="text-sm font-extrabold">Departments in your faculty</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Add a department and its courses — at every level — join your faculty scope. You then manage its courses, topics and people like your own.
                  </p>
                  {!!data.facultyDepartments?.length && (
                    <ul className="mt-3 divide-y divide-border">
                      {data.facultyDepartments.map(d => (
                        <li key={d.code} className="flex items-center gap-2 py-2">
                          <span className="min-w-0 flex-1 truncate text-sm"><span className="font-extrabold">{d.code}</span> <span className="text-muted-foreground">{d.name}</span></span>
                          <button aria-label={`Remove ${d.name} from faculty`} disabled={!!busy}
                            onClick={() => act('rmdept-' + d.code, { action: 'remove-faculty-department', code: d.code }, `${d.code} removed from faculty ✓`)}
                            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50">
                            <Trash2 className="size-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_110px_auto]">
                    <input value={deptName} onChange={e => setDeptName(e.target.value)} placeholder="Department name (e.g. Agriculture)" className={inputCls + ' min-w-0'} />
                    <input value={deptCode} onChange={e => setDeptCode(e.target.value)} placeholder="Code (AGR)" className={inputCls} />
                    <button onClick={() => act('adddept', { action: 'add-faculty-department', code: deptCode, name: deptName }, 'Department added to your faculty ✓')}
                      disabled={!!busy || deptName.trim().length < 3 || deptCode.trim().length < 2}
                      className="flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: tierColor }}>
                      {busy === 'adddept' ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add department
                    </button>
                  </div>
                </section>
              )}

              {data.tier === 'school' && (
                <section className="mt-3 rounded-3xl border bg-card p-4">
                  <p className="text-sm font-extrabold">School identity</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    The school oversees every layer — faculties, departments, levels, people. Set the school’s name and image here.
                  </p>
                  {data.schoolProfile?.imageUrl && (
                    <div className="mt-3">
                      <img src={data.schoolProfile.imageUrl} alt={data.schoolProfile.name || 'School'} className="h-32 w-full rounded-2xl border object-cover" />
                      {data.schoolProfile.name && <p className="mt-1.5 truncate text-sm font-extrabold">{data.schoolProfile.name}</p>}
                    </div>
                  )}
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <input value={schoolName} onChange={e => setSchoolName(e.target.value)} placeholder="School name" className={inputCls + ' min-w-0'} />
                    <input value={schoolImage} onChange={e => setSchoolImage(e.target.value)} placeholder="Image link (https://…)" inputMode="url" className={inputCls + ' min-w-0'} />
                    <button type="button" onClick={() => act('school-profile', { action: 'set-school-profile', name: schoolName, imageUrl: schoolImage }, 'School identity saved ✓')}
                      disabled={!!busy || (!schoolName.trim() && !schoolImage.trim())}
                      className="flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50" style={{ background: tierColor }}>
                      {busy === 'school-profile' ? <Loader2 className="size-4 animate-spin" /> : 'Save'}
                    </button>
                  </div>
                </section>
              )}
            </>
          )}
        </section>
      )}

      {/* ── People (collapsed by default) ───────────────────────────── */}
      <section className="mt-6">
        <button type="button" onClick={() => setPeopleOpen(v => !v)} aria-expanded={peopleOpen}
          className="flex w-full items-center gap-2 px-1 py-1 text-left">
          <span className="flex-1 text-base font-extrabold tracking-tight">People under you</span>
          <span className="text-xs font-semibold text-muted-foreground">{(data?.people || []).length} people</span>
          <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${peopleOpen ? 'rotate-180' : ''}`} />
        </button>
        <p className="px-1 text-xs text-muted-foreground">Contributors &amp; reviewers in your scope. Send a message — it lands in their inbox.</p>

        {peopleOpen && (
          <div className="mt-3 divide-y divide-border rounded-3xl border bg-card">
            {(data?.people || []).map(p => (
              <div key={p.email} className="px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <AuthorAvatar item={{ authorName: p.name, authorAvatar: p.authorAvatar, author: p.email }} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{p.name || p.email}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{[p.department, p.level, p.email].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span style={p.tier ? { background: TIER_COLORS[p.tier] } : undefined} className={'hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold min-[420px]:block ' + (p.tier ? 'text-white' : (p.admin || p.role === 'official' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-sky-500/10 text-sky-600'))}>
                    {p.tier ? TIER_LABELS[p.tier].replace(' Organizer', '') : (p.admin || p.role === 'official' ? 'Reviewer' : 'Contributor')}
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
        )}
      </section>
    </div>
  )
}
