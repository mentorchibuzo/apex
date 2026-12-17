'use client'

// Full-screen note editor: the neat clean paper style notes are read in
// (folders), with the title auto-filled by the caller and everything
// autosynced to a local draft as you type. Pass draftKey to enable the
// autosave/restore; clear it (removeItem) once the note is submitted.
import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import RichTextEditor from '@/components/RichTextEditor'

export default function FullNoteEditor({ open, onClose, title, onTitle, html, onHtml, draftKey = '', hint = '' }) {
  const [sync, setSync] = useState('')
  const restoredFor = useRef('')

  // Restore a synced draft once per open/key.
  useEffect(() => {
    if (!open || !draftKey || restoredFor.current === draftKey) return
    restoredFor.current = draftKey
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null')
      if (saved && (saved.html || saved.title)) {
        if (saved.html) onHtml(saved.html)
        if (saved.title) onTitle(saved.title)
        setSync('Draft restored')
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draftKey])

  // Autosync title + body whenever they change while open.
  useEffect(() => {
    if (!open || !draftKey) return
    setSync('Saving…')
    const t = setTimeout(() => {
      try {
        if (!html && !title) { localStorage.removeItem(draftKey); setSync(''); return }
        localStorage.setItem(draftKey, JSON.stringify({ title, html, at: Date.now() }))
        setSync(`Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`)
      } catch {}
    }, 500)
    return () => clearTimeout(t)
  }, [open, draftKey, title, html])

  // Lock body scroll + Escape to close while open.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-background" role="dialog" aria-modal="true" aria-label="Note editor">
      <div className="flex items-center gap-3 border-b px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
        <button type="button" onClick={onClose} aria-label="Close editor" className="flex size-9 shrink-0 items-center justify-center rounded-lg border transition-colors hover:bg-muted">
          <X className="size-4" />
        </button>
        <input value={title} onChange={e => onTitle(e.target.value)} placeholder="Note title"
          aria-label="Note title"
          className="min-w-0 flex-1 truncate bg-transparent text-lg font-extrabold tracking-tight outline-none placeholder:font-semibold placeholder:text-muted-foreground/50" />
        {!!sync && (
          <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-muted-foreground">
            <span className="size-1.5 rounded-full bg-emerald-500" /> {sync}
          </span>
        )}
        <button type="button" onClick={onClose}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
          <Check className="size-4" /> Done
        </button>
      </div>
      {!!hint && <p className="border-b bg-muted/50 px-4 py-2 text-center text-[11px] font-semibold text-muted-foreground sm:px-5">{hint}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          <RichTextEditor tall toolbar="bottom" value={html} onChange={onHtml} placeholder="Write the note…" />
        </div>
      </div>
    </div>
  )
}
