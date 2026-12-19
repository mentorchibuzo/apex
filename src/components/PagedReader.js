'use client'

// Clean paged reading for long text items: split the HTML at <h2>/<h3>
// boundaries into pages (one section per page), with Prev/Next,
// a page indicator, a slim progress bar, and arrow-key navigation.
// Single-page content renders exactly as before (no chrome).

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export function splitPages(html) {
  const src = String(html || '')
  if (!/<h[23][\s>]/i.test(src)) return [src]
  const parts = src.split(/(<h[23]\b[^>]*>.*?<\/h[23]>)/gis)
  const pages = []
  let buf = ''
  for (const part of parts) {
    if (/^<h[23][\s>]/i.test(part)) {
      if (buf.trim()) pages.push(buf)
      buf = part
    } else {
      buf += part
    }
  }
  if (buf.trim() || !pages.length) pages.push(buf)
  return pages.length ? pages : [src]
}

export default function PagedReader({ html, renderHtml, className = 'prose mt-3 max-w-none dark:prose-invert' }) {
  const pages = useMemo(() => splitPages(html), [html])
  const [page, setPage] = useState(0)
  useEffect(() => { setPage(0) }, [html])
  const safe = Math.min(page, pages.length - 1)
  const shown = pages[safe] || ''

  useEffect(() => {
    if (pages.length <= 1) return
    const onKey = (e) => {
      if (e.key === 'ArrowRight') setPage(p => Math.min(pages.length - 1, p + 1))
      if (e.key === 'ArrowLeft') setPage(p => Math.max(0, p - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pages.length])

  if (pages.length <= 1) {
    return <div className={className} dangerouslySetInnerHTML={{ __html: renderHtml ? renderHtml(html) : html }} />
  }

  const btnCls = 'inline-flex min-h-11 items-center gap-1 rounded-full border px-4 py-2 text-sm font-extrabold transition hover:bg-muted active:scale-[0.98] disabled:opacity-40'
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-muted-foreground">
          Page {safe + 1} of {pages.length}
        </span>
        <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
          <span className="block h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round(((safe + 1) / pages.length) * 100)}%` }} />
        </span>
        <button type="button" className={btnCls} disabled={safe === 0} onClick={() => setPage(p => Math.max(0, p - 1))} aria-label="Previous page">
          <ChevronLeft className="size-4" /> Prev
        </button>
        <button type="button" className={btnCls} disabled={safe >= pages.length - 1} onClick={() => setPage(p => Math.min(pages.length - 1, p + 1))} aria-label="Next page">
          Next <ChevronRight className="size-4" />
        </button>
      </div>
      <div className={className} dangerouslySetInnerHTML={{ __html: renderHtml ? renderHtml(shown) : shown }} />
      <div className="mt-6 flex items-center justify-between border-t pt-4">
        <button type="button" className={btnCls} disabled={safe === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>
          <ChevronLeft className="size-4" /> Previous page
        </button>
        <span className="text-[11px] font-bold tabular-nums text-muted-foreground">{safe + 1} / {pages.length}</span>
        <button type="button" className={btnCls} disabled={safe >= pages.length - 1} onClick={() => setPage(p => Math.min(pages.length - 1, p + 1))}>
          Next page <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
}
