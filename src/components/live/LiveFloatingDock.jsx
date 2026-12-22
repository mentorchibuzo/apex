'use client'

import { useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { ArrowUpRight, MapPin, Maximize2, PhoneOff, Send, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { activityForPath } from '@/lib/live/activity'

// Minimized session dock — the picture-in-picture bubble. Mounted globally
// by LiveSessionProvider (root layout), so it floats over every page while
// the session keeps running: drag it anywhere, Expand jumps back to the
// session page, Leave ends the session from wherever you are.
// No people stack, no text buttons — icon-only actions, plus Time Share:
// a popup composer that posts a where-you-are card into the group chat
// (tap the card in chat to jump exactly there).
export default function LiveFloatingDock({ elapsedLabel, onExpand, onLeave, onShare }) {
  const pathname = usePathname()
  const [shareOpen, setShareOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [pos, setPos] = useState(null) // {x,y} viewport coords once dragged
  const pillRef = useRef(null)
  const dragRef = useRef(null)

  const here = activityForPath(pathname || '/')

  function onPointerDown(e) {
    if (e.button !== undefined && e.button > 0) return
    if (e.target.closest?.('button, textarea, input')) return
    const el = pillRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    dragRef.current = { startX: e.clientX, startY: e.clientY, left: r.left, top: r.top, w: r.width, h: r.height }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
  }

  function onPointerMove(e) {
    const d = dragRef.current
    if (!d) return
    const maxX = Math.max(0, window.innerWidth - d.w - 8)
    const maxY = Math.max(0, window.innerHeight - d.h - 8)
    setPos({
      x: Math.min(Math.max(8, d.left + (e.clientX - d.startX)), maxX),
      y: Math.min(Math.max(8, d.top + (e.clientY - d.startY)), maxY),
    })
  }

  function onPointerUp(e) {
    dragRef.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch {}
  }

  function submitShare(e) {
    e.preventDefault()
    const clean = draft.trim()
    if (!clean) return
    onShare?.(clean, { label: here.label, path: pathname || '/' })
    setDraft('')
    setShareOpen(false)
    toast.success('Shared with the group — tap your card in chat to revisit')
  }

  return (
    <div
      style={pos ? { left: pos.x, top: pos.y } : undefined}
      className={`fixed z-[60] ${pos ? '' : 'bottom-[calc(5rem+env(safe-area-inset-bottom))] right-3 sm:bottom-4'}`}
    >
      {shareOpen && (
        <form
          onSubmit={submitShare}
          className="absolute bottom-full right-0 mb-2 w-[min(300px,calc(100vw-24px))] rounded-3xl border bg-card p-3 shadow-2xl"
        >
          <div className="flex items-center gap-2">
            <Share2 className="size-4 shrink-0" />
            <span className="flex-1 text-sm font-extrabold">Time share</span>
            <button
              type="button"
              onClick={() => setShareOpen(false)}
              aria-label="Close time share"
              className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-muted"
            >
              <X className="size-4" />
            </button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1.5 text-[11px] font-bold">
            <MapPin className="size-3.5 shrink-0 text-red-500" />
            <span className="min-w-0 flex-1 truncate">You are here: {here.label}</span>
            <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
          </p>
          <textarea
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder="Tell the group what you're up to…"
            maxLength={280}
            rows={3}
            autoFocus
            className="mt-2 w-full resize-none rounded-2xl bg-muted px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-40"
          >
            <Send className="size-3.5" /> Share to group
          </button>
        </form>
      )}

      <div
        ref={pillRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="flex max-w-[calc(100vw-24px)] cursor-grab touch-none select-none items-center gap-2 rounded-full border bg-card/95 py-2 pl-3 pr-2 shadow-2xl backdrop-blur active:cursor-grabbing"
      >
        <span className="relative flex size-2.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
          <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
        </span>
        <span className="text-sm font-extrabold tabular-nums">{elapsedLabel}</span>
        <button
          onClick={() => setShareOpen(v => !v)}
          aria-label="Time share — tell the group where you are"
          title="Time share"
          className={`flex size-9 shrink-0 items-center justify-center rounded-full border shadow-sm transition-all active:scale-90 ${shareOpen ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'}`}
        >
          <Share2 className="size-4" />
        </button>
        <button
          onClick={onExpand}
          aria-label="Expand session"
          title="Expand session"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-all active:scale-90"
        >
          <Maximize2 className="size-4" />
        </button>
        <button
          onClick={onLeave}
          aria-label="Leave session"
          title="Leave session"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-600 text-white shadow-sm transition-all active:scale-90"
        >
          <PhoneOff className="size-4" />
        </button>
      </div>
    </div>
  )
}
