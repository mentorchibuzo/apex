'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FileText, BookOpen, HelpCircle, Music, PlayCircle, Image as ImageIcon, Mic, ExternalLink } from 'lucide-react'
import PdfReader from '@/components/PdfReader'
import { PdfCover } from '@/components/MediaCard'
import { readHref } from '@/lib/reader'

export const KIND_ICON = {
  video: PlayCircle, audio: Music, pdf: FileText, book: BookOpen, image: ImageIcon,
  notes: FileText, file: FileText, link: ExternalLink, viva: Mic, osce: FileText,
  sba: HelpCircle, mtf: HelpCircle, tf: HelpCircle, multi: HelpCircle,
  fib: HelpCircle, match: HelpCircle, assertion: HelpCircle,
  case: FileText, saq: FileText, essay: FileText, meq: FileText,
  spotter: ImageIcon, quiz: HelpCircle, suggestion: FileText,
}

export function timeAgo(iso) {
  if (!iso) return ''
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

// A submitted PDF, reviewable before approval: first-page cover thumb +
// the app's own PDF reader inline (expands on demand so queue lists stay
// light). The reader fetches via /api/pdf-proxy by URL, so it works for
// pending items that aren't live yet. Compact contexts (conflict grids)
// link to the full-screen reader instead of expanding.
export function PdfPreviewBlock({ url, title, coverUrl, expandable = true }) {
  const [open, setOpen] = useState(false)
  if (!url || !/^https?:\/\//i.test(url)) return null
  const rasterCover = coverUrl && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(coverUrl) ? coverUrl : null
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="block aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-md border bg-background shadow-sm">
          {rasterCover
            ? <img src={rasterCover} alt="" loading="lazy" className="h-full w-full object-cover" />
            : expandable
              ? <PdfCover url={url} className="h-full w-full" />
              : <span className="flex h-full w-full items-center justify-center"><FileText className="size-5 text-red-500" /></span>}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title || 'PDF document'}</p>
          <p className="text-[11px] text-muted-foreground">PDF — read every page before you approve.</p>
        </div>
        {expandable ? (
          <button type="button" onClick={() => setOpen(v => !v)}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
            <BookOpen className="size-3.5" /> {open ? 'Close reader' : 'Read PDF'}
          </button>
        ) : (
          <Link href={readHref(url, title)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
            <BookOpen className="size-3.5" /> Read PDF
          </Link>
        )}
      </div>
      {expandable && open && (
        <div className="h-[70dvh] overflow-hidden rounded-xl border bg-background">
          <PdfReader bare url={url} title={title} />
        </div>
      )}
      {expandable && open && (
        <p className="text-right text-[11px]">
          <Link href={readHref(url, title)} className="font-bold text-primary">Open full-screen reader ↗</Link>
        </p>
      )}
    </div>
  )
}

export function Preview({ item, compact = false }) {
  const p = item.preview || {}
  if (item.collection === 'questions') {
    return (
      <div className="space-y-1.5 text-sm">
        <p className="font-medium leading-relaxed">{p.question}</p>
        {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="max-h-64 w-full rounded-lg object-contain" />}
        {p.options && (
          <div className="space-y-1">
            {Object.entries(p.options).map(([k, v]) => {
              const correct = Array.isArray(p.correctAnswer) ? p.correctAnswer.map(String) : p.correctAnswer && typeof p.correctAnswer === 'object' ? Object.keys(p.correctAnswer).filter(key => String(p.correctAnswer[key]) === 'true') : [String(p.correctAnswer ?? '')]
              const isC = correct.map(c => c.toLowerCase()).includes(k.toLowerCase());
              return (
                <div key={k} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-[13px] ${isC ? 'bg-green-500/10 text-green-700 dark:text-green-400' : 'bg-muted/60'}`}>
                  <span className="font-black">{k}.</span><span className="flex-1">{v}</span>{isC && <span>✓</span>}
                </div>
              );
            })}
          </div>
        )}
        {p.blankAnswers && <p className="text-xs text-muted-foreground">Accepts: {p.blankAnswers.join(' · ')}</p>}
        {p.pairs && <p className="text-xs text-muted-foreground">{p.pairs.length} pairs: {p.pairs.slice(0, 3).map(x => `${String(x.stem || '').slice(0, 24)}→${x.answer}`).join(' · ')}{p.pairs.length > 3 ? '…' : ''}</p>}
        {p.explanation && <p className="text-xs text-muted-foreground"><strong>Why: </strong>{p.explanation}</p>}
        {p.audioUrl && <a href={p.audioUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary">Open audio ↗</a>}
      </div>
    )
  }
  if (item.collection === 'readings') {
    if (p.pdfUrl) {
      return (
        <div className="space-y-2">
          <PdfPreviewBlock url={p.pdfUrl} title={p.title || item.title} coverUrl={p.coverUrl} expandable={!compact} />
          {!!p.snippet && <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{p.snippet}</p>}
        </div>
      )
    }
    return <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{p.snippet || p.content || '(empty)'}</p>
  }
  if (item.collection === 'suggestions') {
    return (
      <div className="space-y-2">
        <p className="rounded-xl bg-muted/40 px-3 py-2 text-xs"><span className="font-bold">Why: </span>{p.note || '—'}</p>
        {!!p.references?.length && (
          <div className="flex flex-wrap gap-1">
            {p.references.map((r, i) => (
              <a key={i} href={r.url} target="_blank" rel="noreferrer" className="max-w-full truncate rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-primary">↗ {r.label || r.url}</a>
            ))}
          </div>
        )}
        {(p.diffs || []).map((d, i) => (
          <div key={i} className="overflow-hidden rounded-xl border text-xs">
            <p className="bg-muted/60 px-2.5 py-1 font-black uppercase tracking-wide text-[10px] text-muted-foreground">{d.key}</p>
            <p className="px-2.5 py-1.5 text-muted-foreground line-through decoration-red-300">{d.from || '(empty)'}</p>
            <p className="border-t bg-green-500/5 px-2.5 py-1.5 font-medium text-green-700 dark:text-green-400">{d.to || '(empty)'}</p>
          </div>
        ))}
      </div>
    )
  }
  const isPdfUpload = p.itemKind === 'pdf' || p.mime === 'application/pdf' || /\.pdf(\?|#|$)/i.test(String(p.url || ''))
  if (isPdfUpload && p.url) {
    return (
      <div className="space-y-2">
        <PdfPreviewBlock url={p.url} title={p.fileName || item.title} coverUrl={p.thumb || null} expandable={!compact} />
        <p className="truncate text-[11px] text-muted-foreground">{[p.mime, p.size ? `${Math.round(p.size / 1024)} KB` : null].filter(Boolean).join(' · ')}</p>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-3">
      {p.url && (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(p.url) ? (
        <img src={p.url} alt="" loading="lazy" className="size-14 shrink-0 rounded-lg object-cover" />
      ) : null)}
      <div className="min-w-0 text-sm">
        <p className="truncate font-semibold">{p.fileName || item.title}</p>
        <p className="truncate text-xs text-muted-foreground">{[p.itemKind, p.mime, p.size ? `${Math.round(p.size / 1024)} KB` : null].filter(Boolean).join(' · ')}</p>
        {p.description && <p className="mt-0.5 text-xs text-muted-foreground">{p.description}</p>}
        {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary">Open file ↗</a>}
      </div>
    </div>
  )
}

export function StatusBadge({ status, live }) {
  if (live) return <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-green-600">live</span>
  const map = {
    pending: 'bg-amber-500/15 text-amber-600',
    approved: 'bg-green-500/15 text-green-600',
    rejected: 'bg-red-500/15 text-red-600',
    revoked: 'bg-muted text-muted-foreground',
    declined: 'bg-red-500/15 text-red-600',
  }
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${map[status] || 'bg-muted text-muted-foreground'}`}>{status}</span>
}

// Where the actual submitted content lives (course pages / the file itself).
export function contentHref(item) {
  const slug = String(item.courseCode || '').toLowerCase().replace(/\s+/g, '')
  // PDFs open in the in-app reader even while pending (the reader fetches
  // by URL) — the course-page deep link errors for unapproved readings.
  const pdfUrl = item.preview?.pdfUrl
    || ((item.preview?.itemKind === 'pdf' || /\.pdf(\?|#|$)/i.test(String(item.preview?.url || ''))) ? item.preview?.url : null)
  if (pdfUrl) return readHref(pdfUrl, item.title)
  if (item.collection === 'questions' && slug) return `/courses/${slug}/quiz`
  // Readings (books/notes) open in the reader — never the theory examination.
  if (item.collection === 'readings' && slug) return item.id ? `/${slug}?reading=${item.id}` : `/${slug}`
  if (item.collection === 'videos' && slug) return `/courses/${slug}`
  if (item.preview?.url) return item.preview.url
  return null
}
