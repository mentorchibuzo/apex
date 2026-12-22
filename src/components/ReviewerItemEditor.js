'use client'

// The reviewer component for ONE queued item, built like a review surface
// (not a form dump): submitted content preview first — exactly what will
// go live — then an optional in-place edit, then a sticky verdict bar
// (Decline / Save edits / Approve) pinned to the bottom of the sheet.
// Used in-context (BottomSheet) by the Contributors page queue panel —
// the reviewer queue lives on /contributors, there is no separate page.
// onDone(action) fires after a successful verdict; the parent closes/
// refreshes/reopens as needed.

import { useState } from 'react'
import {
  Check, CheckCircle2, ClipboardList, ExternalLink, FileText, Headphones,
  Loader2, NotebookPen, Pencil, PlayCircle, XCircle,
} from 'lucide-react'
import { getToken } from '@/lib/auth'
import AutoTextarea from '@/components/AutoTextarea'
import FullNoteEditor from '@/components/FullNoteEditor'
import { AuthorAvatar, authorDisplayName } from '@/components/AuthorChip'
import { PdfPreviewBlock } from '@/components/ReviewPreview'

const labelCls = 'mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground'
// text-base on mobile (16px) prevents iOS focus-zoom jumps; sm+ drops back.
const inputCls = 'w-full rounded-full border border-transparent bg-muted/70 px-4 py-3 text-base font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card sm:text-sm'
const areaCls = 'w-full resize-none rounded-2xl border border-transparent bg-muted/70 px-4 py-3 text-base font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card sm:text-sm'

export function fmtDate(d) {
  if (!d) return ''
  const dt = new Date(d)
  return isNaN(dt) ? '' : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function kindMeta(item) {
  if (item.collection === 'questions') return { Icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600', label: item.kind === 'fib' ? 'Fill in the blank' : 'Past question' }
  if (item.collection === 'readings') {
    if (item.kind === 'pdf' || item.preview?.pdfUrl) return { Icon: FileText, tint: 'bg-sky-500/10 text-sky-600', label: 'PDF' }
    if (item.kind === 'book') return { Icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600', label: 'Book' }
    return { Icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600', label: 'Notes' }
  }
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
    blankText: '', explanation: '', coverUrl: '',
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
    d.coverUrl = p.coverUrl || ''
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
  if (collection === 'readings') return { title: d.title.trim(), content: d.content, coverUrl: (d.coverUrl || '').trim() }
  return {
    title: d.title.trim(), description: d.description.trim(),
    topic: d.topic.trim(), url: d.url.trim(), courseCode: d.courseCode.trim(),
  }
}

// Exactly what will go live if approved — read-only, student's-eye view.
function ContentPreview({ item }) {
  const p = item.preview || {}
  if (item.collection === 'questions') {
    const correct = Array.isArray(p.correctAnswer) ? p.correctAnswer.map(String)
      : p.correctAnswer && typeof p.correctAnswer === 'object'
        ? Object.keys(p.correctAnswer).filter(key => String(p.correctAnswer[key]) === 'true')
        : [String(p.correctAnswer ?? '')]
    const isFib = p.questionType === 'fib' || (p.blankAnswers || []).length > 0
    return (
      <div className="space-y-3">
        <p className="text-[15px] font-semibold leading-relaxed">{p.question || '—'}</p>
        {isFib ? (
          <div className="flex flex-wrap gap-1.5">
            {(p.blankAnswers || []).map((a, i) => (
              <span key={i} className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">Accepts: {a}</span>
            ))}
          </div>
        ) : (
          <div className="space-y-1.5">
            {Object.entries(p.options || {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => {
              const isC = correct.map(c => c.toLowerCase()).includes(String(k).toLowerCase())
              return (
                <div key={k} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm ${isC ? 'bg-emerald-500/10 font-semibold text-emerald-800 dark:text-emerald-300' : 'bg-muted/70'}`}>
                  <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${isC ? 'bg-emerald-600 text-white' : 'bg-background text-muted-foreground'}`}>{k}</span>
                  <span className="min-w-0 flex-1">{v}</span>
                  {isC && <Check className="size-4 shrink-0" strokeWidth={3} />}
                </div>
              )
            })}
          </div>
        )}
        {p.explanation && (
          <p className="rounded-xl bg-background/70 px-3 py-2 text-[13px] leading-relaxed text-muted-foreground">
            <span className="font-bold text-foreground">Why: </span>{p.explanation}
          </p>
        )}
      </div>
    )
  }
  if (item.collection === 'readings') {
    const plain = String(p.content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    // PDF submissions have no text content — review the file itself in
    // the in-app PDF reader instead of an "(empty note)" dead end.
    if (p.pdfUrl) {
      return (
        <div className="space-y-2">
          {p.title && <p className="text-[15px] font-bold">{p.title}</p>}
          <PdfPreviewBlock url={p.pdfUrl} title={p.title || item.title} coverUrl={p.coverUrl || null} />
          {!!plain && <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{plain}</p>}
        </div>
      )
    }
    return (
      <div className="space-y-2">
        {p.title && <p className="text-[15px] font-bold">{p.title}</p>}
        <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{plain || '(empty note)'}</p>
      </div>
    )
  }
  // user_materials — PDFs review in the in-app reader, not the raw file URL.
  const isPdfUpload = p.itemKind === 'pdf' || p.mime === 'application/pdf' || /\.pdf(\?|#|$)/i.test(String(p.url || ''))
  if (isPdfUpload && p.url) {
    return (
      <div className="space-y-2">
        <PdfPreviewBlock url={p.url} title={p.title || p.fileName || item.title} coverUrl={p.thumb || null} />
        <p className="truncate text-[11px] text-muted-foreground">
          {[p.mime, p.size ? `${Math.round(p.size / 1024)} KB` : null, p.description || null].filter(Boolean).join(' · ')}
        </p>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {/^https?:\/\//.test(p.thumb || '') && (
        <img src={p.thumb} alt="" className="aspect-video w-full rounded-xl border object-cover" />
      )}
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background"><FileText className="size-4 text-muted-foreground" /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{p.title || p.fileName || item.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[item.kind, p.mime, p.size ? `${Math.round(p.size / 1024)} KB` : null].filter(Boolean).join(' · ')}
          </p>
          {p.description && <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{p.description}</p>}
        </div>
        {p.url && (
          <a href={p.url} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
            <ExternalLink className="size-3.5" /> {item.kind === 'pdf' ? 'Open PDF' : item.kind === 'video' ? 'Watch' : item.kind === 'audio' ? 'Listen' : 'Open'}
          </a>
        )}
      </div>
    </div>
  )
}

export function ReviewerItemEditor({ item, onDone, demo = false }) {
  const [draft, setDraft] = useState(() => draftFromItem(item))
  const [origPatchJson] = useState(() => JSON.stringify(patchFromDraft(item.collection, draftFromItem(item))))
  const [editing, setEditing] = useState(false)
  const [showDecline, setShowDecline] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const set = (patch) => setDraft(prev => ({ ...prev, ...patch }))
  const changed = JSON.stringify(patchFromDraft(item.collection, draft)) !== origPatchJson

  async function act(action) {
    if (busy) return
    if (action === 'reject' && reason.trim().length < 3) { setError('Type why you are declining — the contributor sees it.'); return }
    setBusy(action)
    setError('')
    // Demo mode (preview page only): simulate the verdict, never call the API.
    if (demo) { setTimeout(() => onDone?.(action), 450); return }
    try {
      const body = { collection: item.collection, id: item.id, action }
      if (action === 'reject') body.reason = reason.trim()
      else if (changed) body.patch = patchFromDraft(item.collection, draft)
      await api('/api/contributors/review', { method: 'POST', body: JSON.stringify(body) })
      try { localStorage.removeItem(`apex_review_note:${item.collection}:${item.id}`) } catch {}
      onDone?.(action)
    } catch (e) {
      setError(e.message)
      setBusy('')
    }
  }

  const { Icon, tint, label } = kindMeta(item)

  return (
    <div className="pb-1">
      {/* ── Review header ─────────────────────────────────────────────── */}
      <div className="flex items-start gap-3">
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${tint}`}><Icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h3 title={item.title} className="line-clamp-2 break-words text-lg font-extrabold leading-snug tracking-tight">{item.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span className="font-bold text-foreground">{label}</span>
            {item.courseCode && <span>{item.courseCode}</span>}
            {item.topic && <span>· {item.topic}</span>}
            {fmtDate(item.createdAt) && <span>· {fmtDate(item.createdAt)}</span>}
          </p>
          {item.author && (
            <div className="mt-2.5 flex items-center gap-2">
              <AuthorAvatar item={item} size={30} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold leading-tight">{authorDisplayName(item)}</span>
                <span className="block truncate text-[11px] leading-tight text-muted-foreground">{item.author}</span>
              </span>
            </div>
          )}
        </div>
        <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">In review</span>
      </div>

      {/* ── Submitted content ─────────────────────────────────────────── */}
      <section className="mt-4 rounded-2xl border bg-muted/40 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[11px] font-black uppercase tracking-wide text-muted-foreground">Submitted content</p>
          {changed && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-400">Edits not saved yet</span>}
        </div>
        <ContentPreview item={item} />
      </section>

      {item.changeNote && (
        <p className="mt-3 rounded-2xl border border-dashed px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          <span className="font-bold text-foreground">Contributor note: </span>“{item.changeNote}”
        </p>
      )}

      {/* ── Edit in place (collapsed until asked) ─────────────────────── */}
      <button type="button" onClick={() => setEditing(v => !v)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed py-3 text-sm font-extrabold text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
        <Pencil className="size-4" /> {editing ? 'Done editing' : 'Fix something? Edit it here'}
        {changed && !editing && <span className="size-2 rounded-full bg-amber-500" />}
      </button>

      {editing && (
        <section className="mt-4 space-y-4 rounded-2xl border bg-card p-4">
          <p className="text-[11px] font-black uppercase tracking-wide text-muted-foreground">Your edits — applied when you approve or save</p>
          {item.collection === 'user_materials' && (
            <>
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
                <label className={labelCls}>{label} link</label>
                <div className="flex gap-2">
                  <input value={draft.url} onChange={e => set({ url: e.target.value })} inputMode="url" className={inputCls + ' min-w-0 flex-1'} />
                  {/^https?:\/\//.test(draft.url) && (
                    <a href={draft.url} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition-colors hover:bg-muted">
                      <ExternalLink className="size-3.5" /> Open
                    </a>
                  )}
                </div>
              </div>
            </>
          )}

          {item.collection === 'questions' && (
            <>
              <div>
                <label className={labelCls}>Question</label>
                <AutoTextarea value={draft.question} onChange={e => set({ question: e.target.value })} placeholder="Question…" className={areaCls + ' overflow-hidden text-[15px] font-semibold leading-relaxed'} />
              </div>
              <div>
                <label className={labelCls}>Type</label>
                <select value={draft.questionType} onChange={e => set({ questionType: e.target.value })} className="w-full appearance-none rounded-full border border-transparent bg-muted/70 px-4 py-3 text-base font-bold outline-none transition-all focus:border-primary/40 focus:bg-card sm:text-sm">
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
            </>
          )}

          {item.collection === 'readings' && (
            <>
              <div>
                <label className={labelCls}>Title</label>
                <input value={draft.title} onChange={e => set({ title: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Cover page <span className="font-semibold normal-case text-muted-foreground/70">(image link — shown in search &amp; course page; empty = auto cover)</span></label>
                <div className="flex gap-2">
                  <input value={draft.coverUrl} onChange={e => set({ coverUrl: e.target.value })} inputMode="url" placeholder="https://… or /covers/…" className={inputCls + ' min-w-0 flex-1'} />
                  {/^https?:\/\//.test(draft.coverUrl) || draft.coverUrl.startsWith('/') ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={draft.coverUrl} alt="" className="size-11 shrink-0 rounded-xl border object-cover" />
                  ) : null}
                </div>
              </div>
              <button type="button" onClick={() => setNoteOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-dashed py-4 text-sm font-extrabold text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
                <NotebookPen className="size-4" /> Edit note (full screen)
              </button>
              <FullNoteEditor open={noteOpen} onClose={() => setNoteOpen(false)}
                title={draft.title} onTitle={v => set({ title: v })} html={draft.content} onHtml={v => set({ content: v })}
                draftKey={`apex_review_note:${item.collection}:${item.id}`}
                hint={[item.courseCode, item.topic].filter(Boolean).join(' · ')} />
            </>
          )}
        </section>
      )}

      {!!error && <p className="mt-4 text-xs font-semibold text-red-500">{error}</p>}

      {/* ── Decline reason ────────────────────────────────────────────── */}
      {showDecline && (
        <div className="mt-4 rounded-3xl border border-red-500/30 bg-red-500/5 p-4">
          <label className={labelCls} htmlFor="decline-reason">Why are you declining? <span className="font-semibold normal-case text-red-500">(required — the contributor sees this)</span></label>
          <AutoTextarea id="decline-reason" value={reason} onChange={e => setReason(e.target.value)} minRows={3}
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

      {/* ── Sticky verdict bar ────────────────────────────────────────── */}
      <div className="sticky bottom-0 -mx-4 mt-5 border-t bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="flex items-center gap-2">
          {!showDecline && (
            <button onClick={() => setShowDecline(true)} disabled={!!busy}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-red-300 px-4 py-3 text-sm font-extrabold text-red-600 transition-all hover:bg-red-500/10 active:scale-[0.98] disabled:opacity-60">
              <XCircle className="size-4" /> Decline
            </button>
          )}
          <button onClick={() => act('edit')} disabled={!!busy || !changed}
            className="min-h-11 shrink-0 rounded-full border px-4 py-3 text-sm font-extrabold transition-all hover:bg-muted active:scale-[0.98] disabled:opacity-50">
            {busy === 'edit' ? <Loader2 className="size-4 animate-spin" /> : 'Save edits'}
          </button>
          <button onClick={() => act('approve')} disabled={!!busy}
            className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white shadow-sm transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
            {busy === 'approve' ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            {changed ? 'Save & approve' : 'Approve'}
          </button>
        </div>
      </div>
    </div>
  )
}
