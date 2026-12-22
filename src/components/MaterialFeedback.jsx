'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ThumbsUp, ThumbsDown, MessageCircle, Send, Trash2 } from 'lucide-react'
import { getToken, getUser } from '@/lib/auth'
import { toast } from 'sonner'
import TikTokSheet from '@/components/TikTokSheet'
import { timeAgo } from '@/components/ReviewPreview'

// One vote + comments per material, kept deliberately minimal: a slim
// bar pinned to the bottom of every reader (👍 👎 💬). Thumbs-down opens
// the sheet in "why?" mode — pick a reason chip or write your own.
export const DOWN_REASONS = [
  'Wrong or outdated', 'Poor quality', 'Hard to understand',
  'Wrong course or topic', 'Missing content', 'Other',
]

// Derive the feedback target (collection + bare id) from any reader /
// shelf item shape. Returns null for theory, mocks, pending items and
// private folder nodes — those never show the bar.
export function feedbackTargetFor(item) {
  if (!item || item.underReview) return null
  const rawId = String(item.id || '')
  if (/^mock-/.test(rawId)) return null
  const bare = rawId.replace(/^[rvatmpq]-/, '').split(':')[0]
  if (!bare) return null
  if (['reading', 'book'].includes(item.source)) return { collection: 'readings', id: bare }
  if (item.source === 'upload' || /^(m|p)-/.test(rawId)) return { collection: 'user_materials', id: bare }
  if (item.source === 'video') return { collection: 'videos', id: bare }
  return null
}

function hueOf(s) {
  let h = 0
  for (const c of String(s || '?')) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

// compact=true renders just the icon cluster (search cards/rows) instead
// of the reader footer bar — same sheet, less chrome.
export default function MaterialFeedback({ collection, id, title, compact = false }) {
  const [data, setData] = useState(null) // {up,down,commentCount,myVote,reasons,reasonText,comments}
  const [open, setOpen] = useState(false)
  const [askingWhy, setAskingWhy] = useState(false)
  const [selReasons, setSelReasons] = useState([])
  const [reasonText, setReasonText] = useState('')
  const [commentText, setCommentText] = useState('')
  const [busy, setBusy] = useState(false)
  const commentsEndRef = useRef(null)

  const load = useCallback(async () => {
    const t = getToken()
    if (!t || !collection || !id) return
    try {
      const qs = new URLSearchParams({ collection, id })
      const res = await fetch(`/api/material-feedback?${qs.toString()}`, { headers: { Authorization: `Bearer ${t}` } })
      const d = await res.json().catch(() => ({}))
      if (res.ok) setData(d)
    } catch {}
  }, [collection, id])

  useEffect(() => { load() }, [load])

  async function post(body) {
    const t = getToken()
    const res = await fetch('/api/material-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: JSON.stringify({ collection, id, ...body }),
    })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error || 'Could not save')
    return d
  }

  function needsSignIn() {
    if (getToken()) return false
    toast.error('Sign in to rate and comment')
    return true
  }

  async function voteUp() {
    if (needsSignIn() || busy) return
    setBusy(true)
    try {
      const next = data?.myVote === 1 ? 0 : 1
      const d = await post({ action: 'vote', vote: next, reasons: [], reasonText: '' })
      setData(prev => ({ ...(prev || {}), ...d, comments: prev?.comments || [] }))
      if (next === 1) toast.success('Thanks for your feedback!')
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  function openSheet(mode) {
    if (needsSignIn()) return
    if (mode === 'down') {
      setAskingWhy(true)
      setSelReasons(data?.myVote === -1 ? (data.reasons || []) : [])
      setReasonText(data?.myVote === -1 ? (data.reasonText || '') : '')
    } else {
      setAskingWhy(false)
    }
    setOpen(true)
    load()
  }

  async function sendDownvote() {
    if (busy) return
    if (!selReasons.length && reasonText.trim().length < 3) { toast.error('Pick a reason or write what is wrong'); return }
    setBusy(true)
    try {
      const d = await post({ action: 'vote', vote: -1, reasons: selReasons, reasonText: reasonText.trim() })
      setData(prev => ({ ...(prev || {}), ...d, comments: prev?.comments || [] }))
      setAskingWhy(false)
      toast.success('Thanks — the author will see this')
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  async function submitComment(e) {
    e.preventDefault()
    const text = commentText.trim()
    if (!text || busy) return
    setBusy(true)
    try {
      const d = await post({ action: 'comment', text })
      setData(prev => ({
        ...(prev || { up: 0, down: 0, myVote: 0, reasons: [], reasonText: '' }),
        commentCount: d.commentCount,
        comments: [d.comment, ...((prev?.comments) || [])],
      }))
      setCommentText('')
      requestAnimationFrame(() => commentsEndRef.current?.scrollIntoView({ block: 'nearest' }))
    } catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }

  async function deleteComment(c) {
    if (busy) return
    setBusy(true)
    try {
      const d = await post({ action: 'delete-comment', commentId: c.id })
      setData(prev => ({ ...prev, commentCount: d.commentCount, comments: (prev.comments || []).filter(x => x.id !== c.id) }))
      toast.success('Comment deleted')
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  if (!collection || !id) return null

  const up = data?.up || 0
  const down = data?.down || 0
  const commentCount = data?.commentCount ?? (data?.comments?.length || 0)
  const myVote = data?.myVote || 0
  const sheetVote = askingWhy ? -1 : myVote
  const canSendReason = selReasons.length > 0 || reasonText.trim().length >= 3
  const meEmail = (getUser()?.email || '').toLowerCase()

  const thumbBtn = (active, tone) => `flex min-w-11 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold transition-all active:scale-95 ${
    active ? tone : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`

  const compactBtn = (active, tone) => `flex items-center gap-1 rounded-lg px-1.5 py-1.5 transition-all active:scale-95 ${
    active ? tone : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`

  const bar = compact ? (
    <div className="flex items-center gap-0.5" aria-label="Rate this material">
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); voteUp() }} disabled={busy} aria-label="Helpful" aria-pressed={myVote === 1}
        className={compactBtn(myVote === 1, 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400')}>
        <ThumbsUp className="size-3.5" fill={myVote === 1 ? 'currentColor' : 'none'} />
        {up > 0 && <span className="text-[11px] font-bold tabular-nums">{up}</span>}
      </button>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); openSheet('down') }} aria-label="Not helpful" aria-pressed={myVote === -1}
        className={compactBtn(myVote === -1, 'bg-red-500/10 text-red-500')}>
        <ThumbsDown className="size-3.5" fill={myVote === -1 ? 'currentColor' : 'none'} />
        {down > 0 && <span className="text-[11px] font-bold tabular-nums">{down}</span>}
      </button>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); openSheet('comments') }} aria-label="Comments"
        className="flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-muted-foreground transition-all hover:bg-muted hover:text-foreground active:scale-95">
        <MessageCircle className="size-3.5" />
        {commentCount > 0 && <span className="text-[11px] font-bold tabular-nums">{commentCount}</span>}
      </button>
    </div>
  ) : (
      <div className="flex items-center justify-center gap-1.5 px-3 py-2" aria-label="Rate this material">
        <button type="button" onClick={voteUp} disabled={busy} aria-label="Helpful" aria-pressed={myVote === 1}
          className={thumbBtn(myVote === 1, 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400')}>
          <ThumbsUp className="size-4" fill={myVote === 1 ? 'currentColor' : 'none'} />
          {up > 0 && <span className="tabular-nums text-xs">{up}</span>}
        </button>
        <button type="button" onClick={() => openSheet('down')} aria-label="Not helpful" aria-pressed={myVote === -1}
          className={thumbBtn(myVote === -1, 'bg-red-500/10 text-red-500')}>
          <ThumbsDown className="size-4" fill={myVote === -1 ? 'currentColor' : 'none'} />
          {down > 0 && <span className="tabular-nums text-xs">{down}</span>}
        </button>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <button type="button" onClick={() => openSheet('comments')} aria-label="Comments"
          className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold text-muted-foreground transition-all hover:bg-muted hover:text-foreground active:scale-95">
          <MessageCircle className="size-4" />
          <span className="text-xs">{commentCount > 0 ? commentCount : 'Comments'}</span>
        </button>
      </div>
  )

  return (
    <>
      {bar}

      <TikTokSheet
        open={open}
        onOpenChange={(v) => { setOpen(v); if (!v) setAskingWhy(false) }}
        title="Feedback"
        subtitle={title ? <span className="block truncate">{title}</span> : null}
        tall
        zIndex={90}
        footer={(
          <form onSubmit={submitComment} className="flex items-center gap-2">
            <input
              value={commentText}
              onChange={e => setCommentText(e.target.value)}
              maxLength={500}
              placeholder="Add a comment…"
              aria-label="Add a comment"
              className="min-w-0 flex-1 rounded-full border bg-muted/60 px-4 py-2.5 text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary/40 focus:bg-card sm:text-sm"
            />
            <button type="submit" disabled={!commentText.trim() || busy} aria-label="Send comment"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-all hover:opacity-90 active:scale-95 disabled:opacity-40">
              <Send className="size-4" />
            </button>
          </form>
        )}
      >
        <div className="space-y-4 pb-2">
          <div>
            <p className="text-center text-sm font-bold">Was this helpful?</p>
            <div className="mt-2 flex items-center justify-center gap-2">
              <button type="button" onClick={() => { setAskingWhy(false); voteUp() }} disabled={busy} aria-pressed={sheetVote === 1}
                className={`flex flex-col items-center gap-1 rounded-2xl border px-5 py-3 transition-all active:scale-95 ${sheetVote === 1 ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground hover:bg-muted'}`}>
                <ThumbsUp className="size-5" fill={sheetVote === 1 ? 'currentColor' : 'none'} />
                <span className="text-xs font-bold tabular-nums">{up}</span>
              </button>
              <button type="button" onClick={() => { if (!askingWhy) { setAskingWhy(true); setSelReasons(myVote === -1 ? (data?.reasons || []) : []); setReasonText(myVote === -1 ? (data?.reasonText || '') : '') } }} disabled={busy} aria-pressed={sheetVote === -1}
                className={`flex flex-col items-center gap-1 rounded-2xl border px-5 py-3 transition-all active:scale-95 ${sheetVote === -1 ? 'border-red-500/50 bg-red-500/10 text-red-500' : 'text-muted-foreground hover:bg-muted'}`}>
                <ThumbsDown className="size-5" fill={sheetVote === -1 ? 'currentColor' : 'none'} />
                <span className="text-xs font-bold tabular-nums">{down}</span>
              </button>
            </div>
          </div>

          {askingWhy ? (
            <div className="space-y-2.5 rounded-2xl border bg-muted/40 p-3">
              <p className="text-xs font-bold">Sorry it missed — what was wrong?</p>
              <div className="flex flex-wrap gap-1.5">
                {DOWN_REASONS.map(r => {
                  const on = selReasons.includes(r)
                  return (
                    <button key={r} type="button" aria-pressed={on}
                      onClick={() => setSelReasons(prev => on ? prev.filter(x => x !== r) : [...prev, r])}
                      className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}>
                      {r}
                    </button>
                  )
                })}
              </div>
              <textarea
                value={reasonText}
                onChange={e => setReasonText(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Write your own (optional)…"
                aria-label="What was wrong"
                className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary/40 sm:text-sm"
              />
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setAskingWhy(false)} disabled={busy}
                  className="rounded-full border px-4 py-2 text-xs font-extrabold transition-colors hover:bg-muted disabled:opacity-50">
                  Cancel
                </button>
                <button type="button" onClick={sendDownvote} disabled={busy || !canSendReason}
                  className="rounded-full bg-red-600 px-4 py-2 text-xs font-extrabold text-white transition-all hover:bg-red-700 active:scale-[0.98] disabled:opacity-40">
                  {busy ? 'Sending…' : 'Send feedback'}
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">Pick a reason above or write what is wrong — the author sees this.</p>
            </div>
          ) : myVote === -1 ? (
            <div className="flex items-center gap-2 rounded-2xl border bg-muted/40 px-3 py-2.5 text-xs">
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                You said: <span className="font-bold text-foreground">{[...(data?.reasons || []), data?.reasonText ? `“${data.reasonText}”` : null].filter(Boolean).join(' · ') || 'Not helpful'}</span>
              </span>
              <button type="button" onClick={() => { setAskingWhy(true); setSelReasons(data?.reasons || []); setReasonText(data?.reasonText || '') }} className="shrink-0 font-bold text-primary">
                Edit
              </button>
            </div>
          ) : null}

          <div className="border-t pt-3">
            <h3 className="text-sm font-bold">Comments{commentCount > 0 ? ` (${commentCount})` : ''}</h3>
            {!data ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Loading…</p>
            ) : (data.comments || []).length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No comments yet — be the first.</p>
            ) : (
              <ul className="mt-2 space-y-3">
                {(data.comments || []).map(c => (
                  <li key={c.id} className="flex items-start gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white"
                      style={{ background: `hsl(${hueOf(c.authorEmail || c.authorName)} 55% 40%)` }} aria-hidden="true">
                      {String(c.authorName || '?').trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
                        <span className="font-bold">{c.authorName}{c.authorEmail?.toLowerCase() === meEmail ? ' (you)' : ''}</span>
                        {c.createdAt && <span className="text-[10px] text-muted-foreground">{timeAgo(c.createdAt)}</span>}
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed">{c.text}</p>
                    </div>
                    {c.canDelete && (
                      <button type="button" onClick={() => deleteComment(c)} disabled={busy} aria-label="Delete comment"
                        className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40">
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <span ref={commentsEndRef} />
          </div>
        </div>
      </TikTokSheet>
    </>
  )
}
