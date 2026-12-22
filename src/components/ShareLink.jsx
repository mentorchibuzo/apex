'use client'

import { useState, useEffect } from 'react'
import { Share2, BookOpen, Check, Link2, MessageCircle, Send, Mail, Facebook } from 'lucide-react'

// X (Twitter) logo mark — lucide has no X glyph.
function XIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.451-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}
import { toast } from 'sonner'
import TikTokSheet from '@/components/TikTokSheet'

// Reading ids arrive in several shapes: bare ObjectId, `r-<id>` (course
// "all" lists), `<id>:<sectionIdx>` (topic sections). The share link
// (/b/<id>) only ever needs the bare reading id.
export function cleanReadingId(id) {
  return String(id || '').replace(/^[rvatmpq]-/, '').split(':')[0] || null
}

// Shareable path for a reading item: /b/<bareId> (OG cover preview +
// redirect to the reader). The bare id resolves server-side against BOTH
// readings and user_materials uploads, so m-/p- prefixed ids (approved
// uploads from search/browse) mint /b links too — sharing the raw file
// URL instead gave recipients no thumbnail preview. Pending items
// (underReview) never mint a share link.
export function sharePathFor(item) {
  if (!item || item.underReview) return null
  const rawId = String(item.id || '')
  // Dev-gallery mocks have no server document behind them.
  if (/^mock-/.test(rawId)) return item.url || item.href || null
  const id = cleanReadingId(rawId)
  const kindOk = ['book', 'notes', 'text', 'pdf', 'image', undefined].includes(item.kind || undefined)
  const sourceOk = !item.source || ['reading', 'book', 'upload'].includes(item.source)
  const uploadPrefixed = /^(m|p)-/.test(rawId)
  if (id && kindOk && sourceOk && (item.source || uploadPrefixed)) {
    return `/b/${id}`
  }
  return item.url || item.href || null
}

// Gate for shelf/search cards: only items whose source is a public,
// server-resolvable kind (reading / book / approved upload) get a share
// button. This keeps private folder nodes and theory items share-free.
export function bookSharePath(item) {
  if (!item || item.underReview) return null
  if (!['reading', 'book', 'upload'].includes(item.source)) return null
  const p = sharePathFor(item)
  return p && p.startsWith('/b/') ? p : null
}

const ICON_CLS = 'size-[18px]'
const DESTS = [
  { id: 'copy', label: 'Copy link', tint: 'bg-muted text-foreground', Icon: Link2 },
  { id: 'whatsapp', label: 'WhatsApp', tint: 'bg-green-500/10 text-green-600 dark:text-green-400', Icon: MessageCircle },
  { id: 'telegram', label: 'Telegram', tint: 'bg-sky-500/10 text-sky-600 dark:text-sky-400', Icon: Send },
  { id: 'twitter', label: 'X', tint: 'bg-foreground/10 text-foreground', Icon: XIcon },
  { id: 'facebook', label: 'Facebook', tint: 'bg-[#1877F2]/10 text-[#1877F2]', Icon: Facebook },
  { id: 'email', label: 'Email', tint: 'bg-orange-500/10 text-orange-600 dark:text-orange-400', Icon: Mail },
]

// Share button for the reader: opens a sheet whose link (/b/<id>) unfurls
// with the book cover in chat apps, and lands in the reader when tapped.
async function copyText(s) {
  try {
    await navigator.clipboard.writeText(s)
    return true
  } catch {}
  // Fallback for contexts without the async clipboard API (insecure
  // origins, some webviews): hidden textarea + execCommand.
  try {
    const ta = document.createElement('textarea')
    ta.value = s
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

export default function ShareButton({ title, subtitle, path, coverUrl, className = '' }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [nativeShare, setNativeShare] = useState(false)
  useEffect(() => {
    try { setNativeShare(typeof navigator !== 'undefined' && !!navigator.share) } catch {}
  }, [])
  if (!path) return null

  const absUrl = () => {
    try {
      return /^https?:\/\//i.test(path) ? path : `${window.location.origin}${path}`
    } catch {
      return path
    }
  }

  const text = () => `${title || 'Apex book'}\n\n${absUrl()}`

  async function act(id) {
    if (id === 'native') {
      try { await navigator.share({ title: title || 'Apex book', text: title || '', url: absUrl() }) } catch {}
      setOpen(false)
      return
    }
    if (id === 'copy') {
      if (await copyText(absUrl())) {
        setCopied(true)
        setTimeout(() => { setCopied(false); setOpen(false) }, 700)
        toast.success('Link copied!')
      } else {
        toast.error('Copy failed — long-press the link to copy it')
      }
      return
    }
    const t = encodeURIComponent(text())
    const urls = {
      whatsapp: `https://wa.me/?text=${t}`,
      twitter: `https://twitter.com/intent/tweet?text=${t}`,
      telegram: `https://t.me/share/url?url=${encodeURIComponent(absUrl())}&text=${encodeURIComponent(title || '')}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?quote=${t}`,
      email: `mailto:?subject=${encodeURIComponent(title || 'Shared from Apex')}&body=${t}`,
    }
    if (urls[id]) {
      const win = window.open(urls[id], '_blank', 'noopener,noreferrer,width=600,height=500')
      // Popup blocked (some webviews): navigate this tab to the intent.
      if (!win) window.location.href = urls[id]
    }
    setOpen(false)
  }

  return (
    <>
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}
        aria-label="Share this book"
        title="Share"
        className={`flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-muted ${className}`}
      >
        <Share2 className="size-4" />
      </button>
      {/* zIndex 90: the fullscreen reader sits at z-80, so a default
          z-70 sheet would open BEHIND it and look completely broken. */}
      <TikTokSheet open={open} onOpenChange={setOpen} title="Share" subtitle={subtitle || title} zIndex={90}>
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
            {coverUrl ? (
              <span className="block aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-md shadow">
                <img src={coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
              </span>
            ) : (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <BookOpen className="size-5" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{title}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{absUrl()}</span>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {nativeShare && (
              <button
                onClick={() => act('native')}
                className="flex flex-col items-center gap-1 rounded-2xl border p-2.5 transition hover:bg-muted"
              >
                <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Share2 className="size-4" />
                </span>
                <span className="text-[10px] font-semibold">More options</span>
              </button>
            )}
            {DESTS.map(d => (
              <button
                key={d.id}
                onClick={() => act(d.id)}
                className="flex flex-col items-center gap-1 rounded-2xl border p-2.5 transition hover:bg-muted"
              >
                <span className={`flex size-10 items-center justify-center rounded-full ${d.tint}`}>
                  {d.id === 'copy' && copied ? <Check className="size-[18px]" /> : <d.Icon className={ICON_CLS} />}
                </span>
                <span className="text-[10px] font-semibold">{copied && d.id === 'copy' ? 'Copied!' : d.label}</span>
              </button>
            ))}
          </div>
          <p className="text-center text-[11px] text-muted-foreground">The link shows this book&apos;s cover when shared.</p>
        </div>
      </TikTokSheet>
    </>
  )
}
