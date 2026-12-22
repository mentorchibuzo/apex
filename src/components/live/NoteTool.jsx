'use client'

import { useRef, useState } from 'react'
import { Maximize2, Minimize2, StickyNote, X } from 'lucide-react'
import { panelStyleFor, useDraggable } from '@/lib/live/useDraggable'

// Backpack note tool: a small notepad pinned in the workspace corner.
// Text lives in the shell, so minimize/break preserve it; removing the
// tool (X) and re-adding keeps the session's text.
export default function NoteTool({ value, onChange, onClose, zIndex, onRaise }) {
  const panelRef = useRef(null)
  const { pos, dragging, handleProps } = useDraggable(panelRef)
  const [expanded, setExpanded] = useState(false)

  if (expanded) {
    // Expanded = fills the workspace edge-to-edge, like Resources.
    // Text lives in the shell, so shrink/remove never loses it.
    return (
      <div className="absolute inset-0 z-40 flex flex-col bg-card">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <StickyNote className="size-4 shrink-0 text-amber-500" />
          <span className="flex-1 text-sm font-extrabold">Notes</span>
          <button onClick={() => setExpanded(false)} aria-label="Shrink note" title="Shrink" className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
            <Minimize2 className="size-4" />
          </button>
          <button onClick={onClose} aria-label="Remove note tool" className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>
        <textarea
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="Jot it down… key points, formulas, questions to ask."
          autoFocus
          className="min-w-0 flex-1 resize-none bg-transparent p-5 text-base leading-relaxed focus:outline-none"
        />
        <p className="border-t px-4 py-2.5 text-center text-[10px] font-semibold text-muted-foreground">
          {value.length} characters · kept for this session
        </p>
      </div>
    )
  }

  return (
    <div ref={panelRef} onPointerDownCapture={onRaise} style={{ ...panelStyleFor(pos), zIndex }} className="absolute right-4 top-4 flex h-56 w-[min(280px,calc(100%-2rem))] flex-col overflow-hidden rounded-3xl border bg-card shadow-xl">
      <div {...handleProps} className={`flex cursor-grab touch-none select-none items-center gap-2 border-b px-3.5 py-2.5 ${dragging ? 'cursor-grabbing' : ''}`}>
        <StickyNote className="size-4 text-amber-500" />
        <span className="flex-1 text-sm font-extrabold">Notes</span>
        <button onClick={() => setExpanded(true)} aria-label="Expand note" title="Expand" className="flex size-7 items-center justify-center rounded-full hover:bg-muted">
          <Maximize2 className="size-3.5" />
        </button>
        <button onClick={onClose} aria-label="Remove note tool" className="flex size-7 items-center justify-center rounded-full hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="Jot it down… key points, formulas, questions to ask."
        className="min-w-0 flex-1 resize-none bg-transparent p-3.5 text-sm leading-relaxed focus:outline-none"
      />
      <p className="border-t px-3.5 py-2 text-[10px] font-semibold text-muted-foreground">
        {value.length} characters · kept for this session
      </p>
    </div>
  )
}
