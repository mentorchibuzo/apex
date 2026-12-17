'use client'

// Reviewer workspace (officials + admins — a tier above contributors):
// the pending queue of pushed questions/materials/notes. Open an item,
// fix anything in place, then approve (edits applied), save edits only,
// or decline with a required reason. Every verdict earns 5 pts; the
// contributor sees the state and your reason in their history.

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, CheckCircle2, ClipboardList, ExternalLink, FileText, Headphones,
  Loader2, NotebookPen, PlayCircle, ShieldCheck, XCircle,
} from 'lucide-react'
import { getUser, getToken, isViewingAsEditor, setUser } from '@/lib/auth'
import AutoTextarea from '@/components/AutoTextarea'
import FullNoteEditor from '@/components/FullNoteEditor'

const labelCls = 'mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground'
const inputCls = 'w-full rounded-full border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const areaCls = 'w-full resize-none rounded-2xl border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'

function fmtDate(d) {
  if (!d) return ''
  const dt = new Date(d)
  return isNaN(dt) ? '' : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function kindMeta(item) {
  if (item.collection === 'questions') return { Icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600', label: item.kind === 'fib' ? 'Fill in the blank' : 'Past question' }
  if (item.collection === 'readings') return { Icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600', label: 'Notes' }
  if (item.kind === 'video') return { Icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600', label: 'Video' }
  if (item.kind === 'audio') return { Icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600', label: 'Audio' }
  if (item.kind === 'pdf') return { Icon: FileText, tint: 'bg-sky-500/10 text-sky-600', label: 'PDF' }
  return { Icon: FileText, tint: 'bg-muted text-muted-foreground', label: 'File' }
}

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

// Build the editable draft + the patch that represents it, per collection.
function draftFromItem(item) {
  const p = item.preview || {}
  const d = {
    title: '', description: '', topic: item.topic || '', url: '', courseCode: item.courseCode || '',
    content: '', question: '', questionType: 'sba', options: ['', '', '', ''], correctIdx: -1,
    blankText: '', explanation: '',
  }
  if (item.collection === 'questions') {
    d.question = p.question || ''
    d.questionType = p.questionType === 'fib' ? 'fib' : 'sba'
    d.explanation = p.explanation || ''
    d.blankText = (p.blankAnswers || []).join(', ')
    const entries = Object.entries(p.options || {}).sort(([a], [b]) => a.localeCompare(b))
    entries.forEach(([k, v]) => {
      const idx = 'ABCDE'.indexOf(String(k).toUpperCase())
      if (idx >= 0 && idx < 4) d.options[idx] = String(v)
    })
    const ca = p.correctAnswer
    if (typeof ca === 'string') {
      const byLetter = 'ABCDE'.indexOf(ca.toUpperCase())
      if (byLetter >= 0 && ca.length === 1) d.correctIdx = byLetter
      else d.correctIdx = d.options.findIndex(o => o === ca)
    }
  } else if (item.collection === 'readings') {
    d.title = p.title || item.title || ''
    d.content = p.content || ''
  } else {
    d.title = p.title || item.title || ''
    d.description = p.description || ''
    d.topic = p.topic || item.topic || ''
    d.url = p.url || ''
  }
  return d
}

function patchFromDraft(collection, d) {
  if (collection === 'questions') {
    if (d.questionType === 'fib') {
      return {
        question: d.question.trim(), explanation: d.explanation.trim(),
        blankAnswers: d.blankText.split(',').map(s => s.trim()).filter(Boolean),
      }
    }
    const options = {}
    d.options.forEach((o, i) => { const v = String(o || '').trim(); if (v) options['ABCD'[i]] = v })
    return {
      question: d.question.trim(), explanation: d.explanation.trim(), options,
      correctAnswer: d.correctIdx >= 0 ? 'ABCD'[d.correctIdx] : '',
    }
  }
  if (collection === 'readings') return { title: d.title.trim(), content: d.content }
  return {
    title: d.title.trim(), description: d.description.trim(),
    topic: d.topic.trim(), url: d.url.trim(), courseCode: d.courseCode.trim(),
  }
}

export default function ReviewPage() {
  const router = useRouter()
  const [user, setUserState] = useState(null)
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState([])
  const [recent, setRecent] = useState([])
  const [counts, setCounts] = useState({ pending: 0, myReviews: 0 })
  const [myPoints, setMyPoints] = useState(0)
  const [ppv, setPpv] = useState(5)
  const [tab, setTab] = useState('pending')
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(null)
  const [origPatchJson, setOrigPatchJson] = useState('')
  const [showDecline, setShowDecline] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState('')

  const [reviewerOk, setReviewerOk] = useState(false)

  useEffect(() => {
    const u = getUser()
    setUserState(u)
    setReady(true)
    if (!u?.token) {
      router.replace(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)
      return
    }
    // The server is the source of truth for reviewer status: the stored
    // user shape can be stale (profile saves, view-as-editor). /me says
    // isReviewer authoritatively; heal the stored copy while we're here.
    ;(async () => {
      const viewingAsEditor = isViewingAsEditor()
      try {
        const d = await api('/api/contributors/me')
        const ok = !!d.isReviewer && !viewingAsEditor
        setReviewerOk(ok)
        if (!viewingAsEditor) {
          const cur = getUser()
          if (cur) setUser({ ...cur, admin: !!d.admin, role: d.role || cur.role })
        }
        if (ok) await load()
        else setLoading(false)
      } catch {
        const cur = getUser()
        const ok = !viewingAsEditor && (!!cur?.admin || ['official', 'admin'].includes(cur?.role || ''))
        setReviewerOk(ok)
        if (ok) await load()
        else setLoading(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router])

  async function load() {
    setLoading(true)
    try {
      const d = await api('/api/contributors/review')
      setPending(d.pending || [])
      setRecent(d.recent || [])
      setCounts(d.counts || { pending: 0, myReviews: 0 })
      setMyPoints(d.myPoints || 0)
      setPpv(d.pointsPerReview || 5)
      setError('')
      // Deep link from the Contributors reviewer panel: ?item=collection:id
      const wanted = new URLSearchParams(window.location.search).get('item')
      if (wanted) {
        const [col, iid] = wanted.split(':')
        const found = (d.pending || []).find(i => i.collection === col && i.id === iid)
        if (found) openItem(found)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  function openItem(item) {
    const d = draftFromItem(item)
    setDraft(d)
    setOrigPatchJson(JSON.stringify(patchFromDraft(item.collection, d)))
    setSelected(item)
    setShowDecline(false)
    setNoteOpen(false)
    setReason('')
    setError('')
    setNotice('')
    window.scrollTo({ top: 0 })
  }

  function closeItem() {
    setSelected(null)
    setDraft(null)
    setShowDecline(false)
    setReason('')
  }

  const changed = !!selected && !!draft && JSON.stringify(patchFromDraft(selected.collection, draft)) !== origPatchJson

  async function act(action) {
    if (!selected || busy) return
    if (action === 'reject' && reason.trim().length < 3) { setError('Type why you are declining — the contributor sees it.'); return }
    setBusy(action)
    setError('')
    setNotice('')
    try {
      const body = { collection: selected.collection, id: selected.id, action }
      if (action === 'reject') body.reason = reason.trim()
      else if (changed) body.patch = patchFromDraft(selected.collection, draft)
      const d = await api('/api/contributors/review', { method: 'POST', body: JSON.stringify(body) })
      try { localStorage.removeItem(`apex_review_note:${selected.collection}:${selected.id}`) } catch {}
      setNotice(action === 'approve' ? 'Approved ✓ — now live' : action === 'reject' ? 'Declined — contributor notified with your reason' : 'Edits saved ✓')
      closeItem()
      await load()
      if (action === 'edit') {
        // Item is still pending — reopen it fresh from the queue.
        const fresh = (await api('/api/contributors/review')).pending.find(i => i.id === selected.id && i.collection === selected.collection)
        if (fresh) openItem(fresh)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  const outer = 'mx-auto min-h-dvh w-full max-w-2xl px-3 pb-24 pt-5 sm:px-4 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8'
  const backRow = (
    <div className="flex items-center gap-2">
      {selected ? (
        <button type="button" onClick={closeItem} aria-label="Back to queue" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
          <ArrowLeft className="size-4" />
        </button>
      ) : (
        <Link href="/contributors" aria-label="Back to contributors" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
          <ArrowLeft className="size-4" />
        </Link>
      )}
      <p className="text-sm font-bold">{selected ? 'Review item' : 'Review queue'}</p>
      {!!counts.pending && !selected && <span className="ml-auto rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">{counts.pending} waiting</span>}
    </div>
  )

  if (!ready) return <div className={outer}><div className="page-enter mx-auto w-full max-w-2xl">{backRow}</div></div>
  if (!user) return null

  if (!loading && !reviewerOk) {
    return (
      <div className={outer}>
        <div className="page-enter mx-auto w-full max-w-2xl">
          {backRow}
          <section className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ShieldCheck className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-extrabold">Reviewers only</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Reviewing is for officials and admins — a tier above contributors. As a contributor you submit; reviewers approve, decline or edit your work.
              </p>
            </div>
          </section>
        </div>
      </div>
    )
  }

  const set = (patch) => setDraft(prev => ({ ...prev, ...patch }))

  return (
    <div className={outer}>
      <div className="page-enter mx-auto w-full max-w-2xl" key={selected ? `item-${selected.collection}-${selected.id}` : `tab-${tab}`}>
        {backRow}

        {loading ? (
          <div className="mt-6 space-y-3" aria-hidden="true">
            <div className="h-10 w-64 max-w-full animate-pulse rounded-full bg-muted" />
            {[1, 2, 3].map(i => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted" />)}
          </div>
        ) : selected && draft ? (
          <>
            {(() => {
              const { Icon, tint, label } = kindMeta(selected)
              return (
                <div className="mt-5 flex items-start gap-3">
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${tint}`}><Icon className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <h1 title={selected.title} className="line-clamp-2 break-words text-lg font-extrabold leading-snug tracking-tight">{selected.title}</h1>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {[label, selected.courseCode, selected.topic, selected.author, fmtDate(selected.createdAt)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">In review</span>
                </div>
              )
            })()}

            {selected.collection === 'user_materials' && (
              <>
                {/^https?:\/\//.test(selected.preview?.thumb || '') && (
                  <img src={selected.preview.thumb} alt="" className="mt-5 aspect-video w-full rounded-3xl border object-cover" />
                )}
                <div className="mt-5 space-y-4">
                  <div>
                    <label className={labelCls}>Title</label>
                    <input value={draft.title} onChange={e => set({ title: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Description <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                    <AutoTextarea value={draft.description} onChange={e => set({ description: e.target.value })} placeholder="One or two lines on what this covers…" className={areaCls + ' overflow-hidden'} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Topic</label>
                      <input value={draft.topic} onChange={e => set({ topic: e.target.value })} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Course code</label>
                      <input value={draft.courseCode} onChange={e => set({ courseCode: e.target.value })} className={inputCls} />
                    </div>
                  </div>
                <div>
                  <label className={labelCls}>{kindMeta(selected).label} link</label>
                  <div className="flex gap-2">
                    <input value={draft.url} onChange={e => set({ url: e.target.value })} inputMode="url" className={inputCls + ' min-w-0 flex-1'} />
                    {/^https?:\/\//.test(draft.url) && (
                      <a href={draft.url} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition-colors hover:bg-muted">
                        <ExternalLink className="size-3.5" /> {selected.kind === 'pdf' ? 'Open PDF' : selected.kind === 'video' ? 'Watch' : selected.kind === 'audio' ? 'Listen' : 'Open'}
                      </a>
                    )}
                  </div>
                </div>
                </div>
              </>
            )}

            {selected.collection === 'questions' && (
              <div className="mt-5 space-y-4">
                <div>
                  <label className={labelCls}>Question</label>
                  <AutoTextarea value={draft.question} onChange={e => set({ question: e.target.value })} placeholder="Question…" className={areaCls + ' overflow-hidden text-[15px] font-semibold leading-relaxed'} />
                </div>
                <div>
                  <label className={labelCls}>Type</label>
                  <select value={draft.questionType} onChange={e => set({ questionType: e.target.value })} className="w-full appearance-none rounded-full border border-transparent bg-muted/70 px-4 py-3 text-sm font-bold outline-none transition-all focus:border-primary/40 focus:bg-card">
                    <option value="sba">MCQ (SBA)</option>
                    <option value="fib">Fill in the blank</option>
                  </select>
                </div>
                {draft.questionType === 'fib' ? (
                  <div>
                    <label className={labelCls}>Accepted answers (comma-separated)</label>
                    <input value={draft.blankText} onChange={e => set({ blankText: e.target.value })} placeholder="oxygen, O2" className={inputCls} />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className={labelCls}>Options — tap the correct one</label>
                    {draft.options.map((opt, i) => {
                      const sel = draft.correctIdx === i
                      return (
                        <div key={i} className="flex items-center gap-2">
                          <button type="button" onClick={() => set({ correctIdx: i })} aria-label={`Mark option ${'ABCD'[i]} correct`}
                            className={'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-all active:scale-95 ' + (sel ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground hover:text-foreground')}>
                            {'ABCD'[i]}
                          </button>
                          <input value={opt} onChange={e => set({ options: draft.options.map((o, j) => (j === i ? e.target.value : o)) })}
                            style={sel ? { background: 'rgba(5,150,105,0.12)', boxShadow: 'inset 0 0 0 1px #059669' } : undefined}
                            placeholder={`Option ${'ABCD'[i]}`} className={inputCls + ' min-w-0 flex-1'} />
                        </div>
                      )
                    })}
                  </div>
                )}
                <div>
                  <label className={labelCls}>Explanation <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                  <AutoTextarea value={draft.explanation} onChange={e => set({ explanation: e.target.value })} placeholder="Why the answer is correct…" className={areaCls + ' overflow-hidden'} />
                </div>
              </div>
            )}

            {selected.collection === 'readings' && (
              <div className="mt-5 space-y-4">
                <div>
                  <label className={labelCls}>Title</label>
                  <input value={draft.title} onChange={e => set({ title: e.target.value })} className={inputCls} />
                </div>
                <button type="button" onClick={() => setNoteOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-dashed py-4 text-sm font-extrabold text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
                  <NotebookPen className="size-4" /> Edit note (full screen)
                </button>
                {!!draft.content.replace(/<[^>]+>/g, '').trim() && (
                  <p className="line-clamp-3 rounded-2xl border bg-card p-3 text-sm leading-relaxed text-muted-foreground">{draft.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}</p>
                )}
                <FullNoteEditor open={noteOpen} onClose={() => setNoteOpen(false)}
                  title={draft.title} onTitle={v => set({ title: v })} html={draft.content} onHtml={v => set({ content: v })}
                  draftKey={`apex_review_note:${selected.collection}:${selected.id}`}
                  hint={[selected.courseCode, selected.topic].filter(Boolean).join(' · ')} />
              </div>
            )}

            {!!error && <p className="mt-4 text-xs font-semibold text-red-500">{error}</p>}

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <button onClick={() => act('approve')} disabled={!!busy}
                className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white shadow-sm transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
                {busy === 'approve' ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                {changed ? 'Save & approve' : 'Approve'}
              </button>
              <button onClick={() => act('edit')} disabled={!!busy || !changed}
                className="rounded-full border px-5 py-3 text-sm font-extrabold transition-all hover:bg-muted active:scale-[0.98] disabled:opacity-50">
                {busy === 'edit' ? <Loader2 className="size-4 animate-spin" /> : 'Save edits only'}
              </button>
              {!showDecline && (
                <button onClick={() => setShowDecline(true)} disabled={!!busy}
                  className="ml-auto flex items-center gap-1.5 rounded-full border border-red-300 px-5 py-3 text-sm font-extrabold text-red-600 transition-all hover:bg-red-500/10 active:scale-[0.98] disabled:opacity-60">
                  <XCircle className="size-4" /> Decline
                </button>
              )}
            </div>

            {showDecline && (
              <div className="mt-4 rounded-3xl border border-red-500/30 bg-red-500/5 p-4">
                <label className={labelCls} htmlFor="decline-reason">Why are you declining? <span className="font-semibold normal-case text-red-500">(required — the contributor sees this)</span></label>
                <AutoTextarea id="decline-reason" value={reason} onChange={e => setReason(e.target.value)} minRows={3} autoFocus
                  placeholder="e.g. The options don’t match the question — an option is missing." className={areaCls + ' overflow-hidden bg-background'} />
                <div className="mt-3 flex gap-2">
                  <button onClick={() => act('reject')} disabled={!!busy || reason.trim().length < 3}
                    className="flex items-center gap-1.5 rounded-full bg-red-600 px-5 py-2.5 text-sm font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50">
                    {busy === 'reject' ? <Loader2 className="size-4 animate-spin" /> : <XCircle className="size-4" />} Confirm decline
                  </button>
                  <button onClick={() => setShowDecline(false)} disabled={!!busy} className="rounded-full border px-5 py-2.5 text-sm font-extrabold transition-colors hover:bg-muted">Cancel</button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">Review pushed content</h1>
              <span className="ml-auto flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-extrabold text-primary">
                <ShieldCheck className="size-3.5" /> {counts.myReviews} reviewed · {myPoints} pts
              </span>
            </div>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
              Accept, decline with a reason, or edit first.
            </p>

            {!!error && <p className="mt-3 text-xs font-semibold text-red-500">{error}</p>}
            {!!notice && <p className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>}

            <div className="mt-4 flex w-fit rounded-full border bg-card p-0.5">
              {[{ k: 'pending', label: `Waiting (${counts.pending})` }, { k: 'mine', label: `My reviews (${counts.myReviews})` }].map(t => (
                <button key={t.k} onClick={() => setTab(t.k)}
                  className={'rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-colors ' + (tab === t.k ? 'bg-foreground text-background' : 'text-muted-foreground')}>
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'pending' ? (
              pending.length ? (
                <div className="mt-5 space-y-3">
                  {pending.map(item => {
                    const { Icon, tint, label } = kindMeta(item)
                    return (
                      <button key={`${item.collection}-${item.id}`} onClick={() => openItem(item)}
                        className="flex w-full items-start gap-3 rounded-3xl border bg-card p-4 text-left transition-colors hover:bg-muted/50">
                        <span className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${tint}`}><Icon className="size-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span title={item.title} className="line-clamp-2 block break-words text-sm font-bold leading-snug">{item.title}</span>
                          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                            {label} · {[item.courseCode, item.topic, item.author, fmtDate(item.createdAt)].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">In review</span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-5 rounded-3xl border border-dashed p-8 text-center text-sm text-muted-foreground">Queue clear ✓ — nothing waiting for review.</p>
              )
            ) : (
              recent.length ? (
                <div className="mt-5 divide-y divide-border rounded-3xl border bg-card">
                  {recent.map(item => {
                    const { Icon, tint } = kindMeta(item)
                    const approved = item.status !== 'rejected' && item.status !== 'revoked'
                    return (
                      <div key={`${item.collection}-${item.id}`} className="flex items-start gap-3 px-4 py-3">
                        <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tint}`}><Icon className="size-4" /></span>
                        <span className="min-w-0 flex-1">
                          <span title={item.title} className="line-clamp-2 block break-words text-sm font-bold leading-snug">{item.title}</span>
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">
                            {[item.courseCode, fmtDate(item.reviewedAt || item.createdAt)].filter(Boolean).join(' · ')}
                            {item.status === 'rejected' && item.reviewNote ? <span className="text-red-500"> · “{item.reviewNote}”</span> : ''}
                          </span>
                        </span>
                        <span className={'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ' + (approved ? 'bg-emerald-500/10 text-emerald-600' : 'bg-red-500/10 text-red-600')}>
                          {approved ? 'Approved' : 'Declined'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-5 rounded-3xl border border-dashed p-8 text-center text-sm text-muted-foreground">No reviews yet — approve or decline something from the queue.</p>
              )
            )}
          </>
        )}
      </div>
    </div>
  )
}
