'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, X, History, RotateCcw, Pencil } from 'lucide-react'
import { getToken } from '@/lib/auth'
import { Preview, StatusBadge, KIND_ICON, timeAgo } from '@/components/ReviewPreview'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

function getAuthHeaders() {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

// Body of the reviewer detail — used both in the standalone page and in the
// in-context sheet over the review list. onDone() runs after a verdict
// (sheet: close + reload list; page: navigate back to the list).
export function ReviewDetailBody({ collection, id, onDone }) {
  const [item, setItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [rejectFor, setRejectFor] = useState(false)
  const [rejectNote, setRejectNote] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)

  useEffect(() => {
    setLoading(true)
    setItem(null)
    setError('')
    fetch(`/api/admin/review?collection=${encodeURIComponent(collection)}&id=${encodeURIComponent(id)}`, { headers: getAuthHeaders() })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok) throw new Error(d.error || 'Failed to load'); setItem(d.item) })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [collection, id])

  async function act(action, extra = {}) {
    setBusy(action)
    setError('')
    try {
      const isSuggest = collection === 'suggestions'
      const body = isSuggest
        ? { action: action === 'approve' ? 'suggest-approve' : 'suggest-reject', suggestionId: id, note: rejectNote, ...extra }
        : { collection, id, action, ...extra }
      const res = await fetch('/api/admin/review', { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify(body) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Action failed')
      onDone?.()
    } catch (e) { setError(e.message); setBusy('') }
  }

  if (loading) return <div className="space-y-2"><Skeleton className="h-28 w-full rounded-2xl" /><Skeleton className="h-40 w-full rounded-2xl" /></div>
  if (!item) return <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">This item is gone.{error ? ` ${error}` : ''}</p>

  const Icon = KIND_ICON[item.kind] || KIND_ICON.file
  const isSuggestion = collection === 'suggestions'

  return (
    <div className="space-y-3">
      {error && <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-500">{error}</p>}
      <Card className="p-4">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
            {isSuggestion ? <Pencil className="size-4 text-muted-foreground" /> : <Icon className="size-4 text-muted-foreground" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-start gap-2 text-sm font-bold leading-snug">
              <span className="min-w-0 flex-1">{item.title}</span>
              <StatusBadge status={item.status} />
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {[item.courseCode, item.topic, item.author ? `by ${item.author}` : null, item.createdAt ? `submitted ${timeAgo(item.createdAt)}` : null].filter(Boolean).join(' · ')}
            </p>
            {(item.reviewedBy || item.reviewNote) && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {item.reviewedBy ? `Reviewed by ${item.reviewedBy}${item.reviewedAt ? ` · ${timeAgo(item.reviewedAt)}` : ''}` : ''}
                {item.reviewNote ? ` · “${item.reviewNote}”` : ''}
              </p>
            )}
          </div>
        </div>
        {item.changeNote && <p className="mt-2 text-xs text-muted-foreground"><span className="font-bold text-foreground">Contributor note: </span>{item.changeNote}</p>}
        <div className="mt-3 rounded-xl bg-muted/40 p-3">
          <Preview item={item} />
        </div>
        {!!item.references?.length && (
          <div className="mt-2 flex flex-wrap gap-1">
            {item.references.map((r, i) => (
              <a key={i} href={r.url} target="_blank" rel="noreferrer" className="max-w-full truncate rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-primary">↗ {r.label || r.url}</a>
            ))}
          </div>
        )}
        {!!item.attachments?.length && (
          <p className="mt-2 text-[11px] text-muted-foreground">📎 {item.attachments.map(a => a.name).join(', ')}</p>
        )}
        {isSuggestion && item.targetRef?.id && item.targetRef.id !== 'undefined' && (
          <p className="mt-2 text-xs">
            <Link href={`/admin/review/${item.targetRef.collection}/${item.targetRef.id}?from=suggest`} className="font-bold text-primary">Open the item being edited ↗</Link>
          </p>
        )}
      </Card>

      {!!item.versions?.length && (
        <div className="rounded-xl bg-muted/40 p-2">
          <button onClick={() => setHistoryOpen(v => !v)} className="flex w-full items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
            <History className="size-3.5" /> Version history ({item.versions.length})
          </button>
          {historyOpen && (
            <div className="mt-1.5 space-y-1.5">
              {[...item.versions].reverse().map(v => (
                <div key={v.v} className="flex items-center gap-2 rounded-lg bg-background px-2 py-1.5 text-[11px]">
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-black">v{v.v}</span>
                  <span className="min-w-0 flex-1 truncate">{v.note || '—'}{v.by ? ` · ${v.by}` : ''}{v.at ? ` · ${timeAgo(v.at)}` : ''}</span>
                  {v.hasSnapshot && (
                    <button disabled={!!busy} onClick={() => act('revert', { versionIndex: v.idx })} className="flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold text-amber-600 disabled:opacity-50">
                      <RotateCcw className="size-3" /> Revert
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {item.status === 'pending' && (
        rejectFor ? (
          <div className="space-y-1.5">
            <input value={rejectNote} onChange={e => setRejectNote(e.target.value)} placeholder="Reason (sent to the contributor)…" className="w-full rounded-xl border bg-background px-3 py-2 text-xs outline-none" autoFocus />
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { setRejectFor(false); setRejectNote('') }}>Cancel</Button>
              <Button size="sm" disabled={!!busy} onClick={() => act('reject', { note: rejectNote })} className="bg-red-600 hover:bg-red-700">
                {busy ? '…' : 'Confirm reject'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setRejectFor(true)} className="text-red-500">
              <X className="mr-1 size-3.5" /> Reject
            </Button>
            <Button size="sm" disabled={!!busy} onClick={() => act('approve')} className="bg-green-600 hover:bg-green-700">
              {busy === 'approve' ? '…' : <><Check className="mr-1 size-3.5" /> {isSuggestion ? 'Apply edit' : 'Approve'}</>}
            </Button>
          </div>
        )
      )}

      {item.status === 'approved' && !isSuggestion && (
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act('revoke')} className="w-full text-red-500">
          {busy === 'revoke' ? '…' : 'Revoke — take this down'}
        </Button>
      )}
    </div>
  )
}
