'use client'

import Link from 'next/link'
import { BookOpen, NotebookPen } from 'lucide-react'
import SaveToFolder from '@/components/SaveToFolder'
import { PdfCover } from '@/components/MediaCard'
import ShareButton, { bookSharePath } from '@/components/ShareLink'
import MaterialFeedback, { feedbackTargetFor } from '@/components/MaterialFeedback'

// Shared book display language: 2-col cover grid — title / author / year
// under each cover. Used by the search library and the My Files PDF aisle.
export function uploaderOf(item) {
  const m = String(item.subtitle || '').match(/by\s+(.+)$/)
  return m ? m[1].trim() : 'Study bank'
}

export function savePayload(item, fallbackKind) {
  return {
    name: item.title, itemKind: item.kind || fallbackKind,
    refId: String(item.id || '').replace(/^(v|a|p|t|r|m|q)-/, ''),
    href: item.href || item.url || null, url: item.url || null,
    courseCode: item.courseCode || null, subtitle: item.subtitle || null,
  }
}

export function bookAuthor(item) {
  const u = uploaderOf(item)
  if (u !== 'Study bank') return u
  return item.courseCode || ({ pdf: 'PDF', notes: 'Note', theory: 'Theory', image: 'Image', link: 'Link', file: 'File' }[item.kind] || 'Book')
}

// Books and notes are READING material: both open in the reader on their
// course page via the ?reading=<id> deep link. They must NEVER fall back
// to /courses/<code>/theory — that is the theory EXAMINATION page.
export function bookHref(item) {
  if (!item) return null
  const href = item.href || null
  // An explicit reader deep link from the API always wins.
  if (href && String(href).includes('reading=')) return href
  if (item.kind === 'pdf') return item.url || href || null
  if (item.url && !String(item.url).includes('/courses') && !String(href || '').includes('/courses')) return item.url
  if (href) return href
  const slug = String(item.courseCode || '').toLowerCase().replace(/\s+/g, '')
  if (!slug) return null
  const refId = String(item.id || '').replace(/^(v|a|p|t|r|m|q)-/, '').split(':')[0]
  if (['book', 'notes', 'text'].includes(item.kind) && refId) return `/${slug}?reading=${refId}`
  return `/${slug}`
}

function thumbHue(s) {
  let h = 0
  for (const c of String(s || '?')) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

function BookBadge({ item }) {
  const label = item.kind === 'book' ? 'Book' : item.kind === 'pdf' ? 'PDF' : null
  if (!label) return null
  return (
    <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
      {label}
    </span>
  )
}

export function BookCover({ item }) {
  if (item.coverUrl) {
    return (
      <>
        <img src={item.coverUrl} alt={item.title} className="h-full w-full object-cover" loading="lazy" />
        <BookBadge item={item} />
      </>
    )
  }
  if (item.kind === 'pdf' && item.url) {
    return (
      <>
        <PdfCover url={item.url} className="h-full w-full" />
        <BookBadge item={item} />
      </>
    )
  }
  const h = thumbHue(item.title)
  return (
    <span className="flex h-full w-full items-center justify-center"
      style={{ background: `linear-gradient(135deg, hsl(${h} 50% 42%), hsl(${(h + 40) % 360} 55% 28%)` }}>
      <BookBadge item={item} />
      <BookOpen className="size-8 text-white/70" />
    </span>
  )
}

// Notes are NOT books: no cover grid. A note renders as a compact list row
// (notebook icon, title, course · Note) that opens in the reader.
export function NoteRow({ item }) {
  const href = bookHref(item)
  const internal = href && String(href).startsWith('/')
  // Meta line stays short: course · chapter (no redundant "· Note").
  const meta = [item.courseCode, item.order >= 1 ? `Chapter ${item.order}` : null].filter(Boolean).join(' · ')
    || String(item.subtitle || '').replace(/\s*·\s*Note\s*$/, '')
  const fbTarget = feedbackTargetFor(item)
  const body = (
    <>
      {item.kind === 'image' && item.url ? (
        <span className="block size-11 shrink-0 overflow-hidden rounded-xl">
          <img src={item.url} alt="" className="size-full object-cover" loading="lazy" />
        </span>
      ) : (
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <NotebookPen className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{item.title}</span>
        <span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="truncate">{meta}</span>
          {fbTarget && (
            <span className="-mr-1 shrink-0" onClick={e => e.preventDefault()}>
              <MaterialFeedback compact collection={fbTarget.collection} id={fbTarget.id} title={item.title} />
            </span>
          )}
        </span>
      </span>
    </>
  )
  const cls = 'flex min-w-0 flex-1 items-center gap-3 py-2.5'
  return (
    <div className="-mx-3 flex items-center gap-0.5 px-3 transition-colors hover:bg-muted/40">
      {href && internal ? (
        <Link href={href} className={cls}>{body}</Link>
      ) : href ? (
        <a href={href} target="_blank" rel="noreferrer" className={cls}>{body}</a>
      ) : (
        <span className={cls}>{body}</span>
      )}
      {bookSharePath(item) && (
        <ShareButton title={item.title} subtitle={meta || null} path={bookSharePath(item)} coverUrl={item.coverUrl || item.thumb || null} />
      )}
      <SaveToFolder icon payload={savePayload(item, 'notes')} />
    </div>
  )
}

export default function BookGrid({ items }) {
  return (
      <div className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {(items || []).map((item) => {
        const href = bookHref(item)
        const pdfUrl = item.kind === 'pdf' && (item.url || item.href) && /^https?:\/\//.test(item.url || item.href)
          ? `/read?url=${encodeURIComponent(item.url || item.href)}&title=${encodeURIComponent(item.title || 'Reading')}`
          : null
        const openHref = pdfUrl || href
        const internal = openHref && String(openHref).startsWith('/')
        const fbTarget = feedbackTargetFor(item)
        return (
          <div key={item.id} className="min-w-0">
            <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl shadow-md ring-1 ring-border/60">
              {openHref && !internal ? (
                <a href={openHref} target="_blank" rel="noreferrer" className="block h-full w-full"><BookCover item={item} /></a>
              ) : openHref ? (
                <Link href={openHref} className="block h-full w-full"><BookCover item={item} /></Link>
              ) : (
                <span className="block h-full w-full"><BookCover item={item} /></span>
              )}
              <span className="absolute right-1.5 top-1.5 flex items-center rounded-full bg-background/90 p-0.5 shadow-sm backdrop-blur">
                {bookSharePath(item) && (
                  <ShareButton title={item.title} subtitle={item.subtitle || item.courseCode || null} path={bookSharePath(item)} coverUrl={item.coverUrl || item.thumb || null} />
                )}
                <SaveToFolder icon payload={savePayload(item, item.kind)} />
              </span>
            </div>
            <div className="mt-2.5">
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                {openHref && !internal ? (
                  <a href={openHref} target="_blank" rel="noreferrer" className="hover:underline">{item.title}</a>
                ) : openHref ? (
                  <Link href={openHref} className="hover:underline">{item.title}</Link>
                ) : item.title}
              </h3>
              <div className="mt-0.5 flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{[bookAuthor(item), item.year].filter(Boolean).join(' · ')}</p>
                {fbTarget && (
                  <span className="-mr-1.5 shrink-0">
                    <MaterialFeedback compact collection={fbTarget.collection} id={fbTarget.id} title={item.title} />
                  </span>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
