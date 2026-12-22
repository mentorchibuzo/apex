'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { getToken, isAdmin } from '@/lib/auth'
import { Preview, StatusBadge, KIND_ICON, timeAgo, contentHref } from '@/components/ReviewPreview'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

// Body of one of YOUR submissions — used in the standalone page and in the
// in-context sheet over the contributions lists. Differs only in the
// reviewer shortcut: inside a sheet (onReview) it stays in context;
// on its own page it links out to the reviewer detail.
export function ContributionDetailBody({ collection, id, onReview }) {
  const [item, setItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    setAdmin(isAdmin())
    const t = getToken()
    if (!t) { setError('Sign in to see this contribution.'); setLoading(false); return }
    setLoading(true)
    setItem(null)
    fetch(`/api/contributions/item?collection=${encodeURIComponent(collection)}&id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok) throw new Error(d.error || 'Failed to load'); setItem(d.item) })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [collection, id])

  if (loading) return <div className="space-y-2"><Skeleton className="h-28 w-full rounded-2xl" /><Skeleton className="h-40 w-full rounded-2xl" /></div>
  if (error) return <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-500">{error}</p>
  if (!item) return <p className="py-8 text-center text-sm text-muted-foreground">Not found.</p>

  const Icon = KIND_ICON[item.kind] || KIND_ICON.file
  const hrefOut = contentHref(item)
  const isExternal = hrefOut && /^https?:\/\//.test(hrefOut)

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted"><Icon className="size-4 text-muted-foreground" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-start gap-2 text-sm font-bold leading-snug">
              <span className="min-w-0 flex-1">{item.title}</span>
              <StatusBadge status={item.status} />
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {[item.courseCode, item.topic, item.createdAt ? `submitted ${timeAgo(item.createdAt)}` : null].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        {item.status === 'pending' && (
          <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-600">
            Waiting for a reviewer — this goes here once it&apos;s approved.
          </p>
        )}
        {item.status === 'approved' && (
          <p className="mt-3 rounded-xl bg-green-500/10 px-3 py-2 text-xs font-semibold text-green-600">Live ✓ visible to everyone.</p>
        )}
        {(item.status === 'rejected' || item.status === 'revoked') && (
          <p className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-500">
            Not live.{item.reviewNote ? ` Reviewer: “${item.reviewNote}”` : ''}
          </p>
        )}
        {!item.reviewNote && item.reviewedBy && item.status !== 'pending' && (
          <p className="mt-2 text-[11px] text-muted-foreground">Last reviewed by {item.reviewedBy}</p>
        )}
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
      </Card>

      {hrefOut && (
        isExternal ? (
          <a href={hrefOut} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl border bg-card p-3 text-sm font-bold">
            Open the submitted content <span className="flex-1" /><ChevronRight className="size-4 text-muted-foreground" />
          </a>
        ) : (
          <Link href={hrefOut} className="flex items-center gap-2 rounded-xl border bg-card p-3 text-sm font-bold">
            {String(hrefOut).startsWith('/read?') ? 'Read the submitted PDF' : 'Open in its course'} <span className="flex-1" /><ChevronRight className="size-4 text-muted-foreground" />
          </Link>
        )
      )}

      {admin && item.status === 'pending' && (
        onReview ? (
          <button onClick={onReview} className="flex w-full items-center gap-2 rounded-xl bg-amber-500 px-3 py-3 text-left text-sm font-bold text-white">
            Review this request <span className="flex-1" /><ChevronRight className="size-4" />
          </button>
        ) : (
          <Link href={`/admin/review/${item.collection}/${item.id}?from=pending`} className="flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-3 text-sm font-bold text-white">
            Review this request <span className="flex-1" /><ChevronRight className="size-4" />
          </Link>
        )
      )}
    </div>
  )
}
