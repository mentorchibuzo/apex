'use client'

// University topic/activity edits waiting for a same-university
// reviewer (/api/curriculum/overlays). Nothing here is live yet —
// approving makes the edit visible to that university's students
// only; declining (reason required) deletes the proposal and the
// universal topic stays untouched. Renders nothing for non-reviewers.
import { useState, useEffect, useCallback } from 'react'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { getToken } from '@/lib/auth'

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

export function TopicOverlayReview() {
  const [items, setItems] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [declineFor, setDeclineFor] = useState('')
  const [reason, setReason] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    try {
      const d = await api('/api/curriculum/overlays')
      setItems(d.pending || [])
    } catch {
      setItems(null)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function act(item, action) {
    if (busyId) return
    if (action === 'decline' && reason.trim().length < 3) return
    setBusyId(item.collection + ':' + item.id)
    setNotice('')
    try {
      await api('/api/curriculum/overlays', {
        method: 'POST',
        body: JSON.stringify({ collection: item.collection, id: item.id, action, reason: action === 'decline' ? reason.trim() : undefined }),
      })
      setNotice(action === 'approve' ? 'Approved ✓ — live for your university' : 'Declined — organizer notified')
      setDeclineFor('')
      setReason('')
      await load()
    } catch (e) {
      setNotice(e.message)
    } finally {
      setBusyId('')
    }
  }

  if (!items?.length) return null

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3 px-1">
        <h2 className="text-base font-extrabold tracking-tight">University edits</h2>
        <span className="ml-auto rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">
          {items.length} waiting
        </span>
      </div>
      <p className="mt-1 px-1 text-xs leading-relaxed text-muted-foreground">
        Topic changes from organizers at your university. Nothing is visible to students until you approve — approving applies it to your university only.
      </p>
      {!!notice && <p className="mt-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>}

      <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border bg-card">
        {items.map(it => {
          const key = it.collection + ':' + it.id
          const busy = busyId === key
          return (
            <div key={key} className="px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-extrabold text-violet-600">{it.kindLabel}</span>
                {it.courseCode && <span className="text-[11px] font-bold text-muted-foreground">{it.courseCode}</span>}
                {it.university && <span className="text-[11px] font-bold text-muted-foreground">· {it.university}</span>}
                {it.author && <span className="max-w-[40%] truncate text-[11px] font-bold text-muted-foreground">by {it.author}</span>}
              </div>
              <p className="mt-1.5 text-sm font-semibold leading-relaxed">
                {it.baseTitle && it.baseTitle !== it.title
                  ? <><span className="text-muted-foreground line-through decoration-muted-foreground/50">{it.baseTitle}</span> <span aria-hidden="true">→</span> {it.deleted ? <span className="text-red-600">remove topic</span> : it.title}</>
                  : it.deleted
                    ? <span className="text-red-600">Remove “{it.title}”</span>
                    : it.title}
              </p>
              {declineFor === key ? (
                <div className="mt-2 flex gap-2">
                  <input autoFocus value={reason} onChange={e => setReason(e.target.value)}
                    placeholder="Why decline? (organizer sees this)"
                    className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-red-400" />
                  <button onClick={() => act(it, 'decline')} disabled={busy || reason.trim().length < 3}
                    className="flex shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-50">
                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : <XCircle className="size-3.5" />} Decline
                  </button>
                  <button onClick={() => { setDeclineFor(''); setReason('') }} disabled={busy}
                    className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors hover:bg-muted">Cancel</button>
                </div>
              ) : (
                <div className="mt-2 flex gap-2">
                  <button onClick={() => act(it, 'approve')} disabled={!!busyId}
                    className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50">
                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Approve
                  </button>
                  <button onClick={() => { setDeclineFor(key); setReason('') }} disabled={!!busyId}
                    className="flex items-center gap-1.5 rounded-full border border-red-300 px-3.5 py-1.5 text-xs font-extrabold text-red-600 transition-all hover:bg-red-500/10 active:scale-[0.98] disabled:opacity-50">
                    <XCircle className="size-3.5" /> Decline
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
