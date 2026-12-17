'use client'

import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { getToken } from '@/lib/auth'
import { StatusBadge, timeAgo } from '@/components/ReviewPreview'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

function headers() {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

// Body of one contributor-access request — used in the standalone page and
// in the in-context sheet over the requests list. onDone() after a verdict.
export function RequestDetailBody({ id, onDone }) {
  const [req, setReq] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    setReq(null)
    fetch(`/api/contribute/requests?id=${encodeURIComponent(id)}`, { headers: headers() })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok) throw new Error(d.error || 'Failed to load'); setReq(d.request) })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [id])

  async function decide(action) {
    if (!req || busy) return
    setBusy(action)
    setError('')
    try {
      const res = await fetch('/api/contribute/requests', {
        method: 'PATCH', headers: headers(), body: JSON.stringify({ email: req.email, action }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Failed (${res.status})`)
      onDone?.()
    } catch (e) { setError(e.message); setBusy('') }
  }

  if (loading) return <div className="space-y-2"><Skeleton className="h-24 w-full rounded-2xl" /><Skeleton className="h-32 w-full rounded-2xl" /></div>
  if (!req) return <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">This request is gone.{error ? ` ${error}` : ''}</p>

  return (
    <div className="space-y-3">
      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-600">{error}</p>}
      <Card className="p-4">
        <p className="flex items-start gap-2 text-base font-black">
          <span className="min-w-0 flex-1 truncate">{req.name || req.email}</span>
          <StatusBadge status={req.status} />
        </p>
        <p className="mt-0.5 text-sm text-primary">{req.email}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-muted/50 p-2.5"><p className="font-black uppercase tracking-wide text-[10px] text-muted-foreground">Department</p><p className="mt-0.5 font-bold">{req.department || '—'}</p></div>
          <div className="rounded-xl bg-muted/50 p-2.5"><p className="font-black uppercase tracking-wide text-[10px] text-muted-foreground">Level</p><p className="mt-0.5 font-bold">{req.level || '—'}</p></div>
          <div className="rounded-xl bg-muted/50 p-2.5"><p className="font-black uppercase tracking-wide text-[10px] text-muted-foreground">Asked</p><p className="mt-0.5 font-bold">{req.createdAt ? new Date(req.createdAt).toLocaleString() : timeAgo(req.createdAt)}</p></div>
          <div className="rounded-xl bg-muted/50 p-2.5"><p className="font-black uppercase tracking-wide text-[10px] text-muted-foreground">Decision</p><p className="mt-0.5 font-bold capitalize">{req.decidedBy ? `${req.status} by ${req.decidedBy}` : '—'}</p></div>
        </div>
        {req.note && (
          <div className="mt-3 rounded-xl bg-muted/50 p-3">
            <p className="text-[11px] font-black uppercase tracking-wide text-muted-foreground">Their note</p>
            <p className="mt-1 text-sm italic leading-relaxed">“{req.note}”</p>
          </div>
        )}
      </Card>

      {req.status === 'pending' ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" disabled={!!busy} onClick={() => decide('decline')} className="text-red-500">
            <X className="mr-1 size-4" /> {busy === 'decline' ? 'Declining…' : 'Decline'}
          </Button>
          <Button disabled={!!busy} onClick={() => decide('approve')} className="bg-emerald-600 hover:bg-emerald-700">
            <Check className="mr-1 size-4" strokeWidth={3} /> {busy === 'approve' ? 'Approving…' : 'Approve as editor'}
          </Button>
        </div>
      ) : (
        <p className="rounded-xl bg-muted px-3 py-2.5 text-center text-xs font-semibold text-muted-foreground">
          Already {req.status}{req.decidedBy ? ` by ${req.decidedBy}` : ''}{req.decidedAt ? ` · ${timeAgo(req.decidedAt)}` : ''}
        </p>
      )}
    </div>
  )
}
