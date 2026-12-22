'use client'

import { useRef, useState } from 'react'
import { Check, ListChecks, Maximize2, Minimize2, Plus, Trash2, X } from 'lucide-react'
import { panelStyleFor, useDraggable } from '@/lib/live/useDraggable'

// Backpack tasks tool: a tiny session checklist pinned in the workspace.
export default function TasksTool({ onClose, zIndex, onRaise }) {
  const panelRef = useRef(null)
  const { pos, dragging, handleProps } = useDraggable(panelRef)
  const [items, setItems] = useState([
    { id: 't1', text: 'Finish GSS 212 — Chapter 3 reading', done: false },
    { id: 't2', text: 'CO3 quiz run (aim 80%+)', done: true },
    { id: 't3', text: 'Flashcards — MTH 101 deck', done: false },
  ])
  const [draft, setDraft] = useState('')
  const [expanded, setExpanded] = useState(false)

  const doneCount = items.filter(i => i.done).length

  function add(e) {
    e.preventDefault()
    const clean = draft.trim()
    if (!clean) return
    setItems(prev => [...prev, { id: `t-${Date.now()}`, text: clean.slice(0, 120), done: false }])
    setDraft('')
  }

  function row(it, big = false) {
    return (
      <div key={it.id} className={`group flex items-center gap-2 rounded-xl hover:bg-muted/60 ${big ? 'px-2 py-2.5' : 'px-1.5 py-1.5'}`}>
        <button
          onClick={() => setItems(prev => prev.map(x => (x.id === it.id ? { ...x, done: !x.done } : x)))}
          aria-label={it.done ? 'Mark not done' : 'Mark done'}
          className={`flex shrink-0 items-center justify-center rounded-full border transition-all active:scale-90 ${big ? 'size-6' : 'size-5'} ${it.done ? 'border-emerald-500 bg-emerald-500 text-white' : 'hover:border-emerald-500'}`}
        >
          {it.done && <Check className={big ? 'size-4' : 'size-3'} />}
        </button>
        <span className={`min-w-0 flex-1 truncate font-semibold ${big ? 'text-[15px]' : 'text-[13px]'} ${it.done ? 'text-muted-foreground line-through' : ''}`}>{it.text}</span>
        <button
          onClick={() => setItems(prev => prev.filter(x => x.id !== it.id))}
          aria-label="Delete task"
          className={`flex shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-60 transition-all hover:text-red-500 active:scale-90 ${big ? 'size-8' : 'size-6'}`}
        >
          <Trash2 className={big ? 'size-4' : 'size-3.5'} />
        </button>
      </div>
    )
  }

  if (expanded) {
    // Expanded = fills the workspace edge-to-edge, like Resources/Note.
    // Checklist state lives above, so expand/shrink never loses it.
    return (
      <div className="absolute inset-0 z-40 flex flex-col bg-card">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <ListChecks className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="flex-1 text-sm font-extrabold">Tasks</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold text-muted-foreground">{doneCount}/{items.length} done</span>
          <button onClick={() => setExpanded(false)} aria-label="Shrink tasks" title="Shrink" className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
            <Minimize2 className="size-4" />
          </button>
          <button onClick={onClose} aria-label="Remove tasks tool" className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
          {items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">All clear — add your next study task below.</p>
          )}
          {items.map(it => row(it, true))}
        </div>
        <form onSubmit={add} className="flex items-center gap-2 border-t p-3">
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder="Add a task…"
            maxLength={120}
            className="min-w-0 flex-1 rounded-full bg-muted px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Add task"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-all active:scale-90 disabled:opacity-40"
          >
            <Plus className="size-5" />
          </button>
        </form>
      </div>
    )
  }

  return (
    <div ref={panelRef} onPointerDownCapture={onRaise} style={{ ...panelStyleFor(pos), zIndex }} className="absolute left-4 top-16 flex max-h-[55%] w-[min(280px,calc(100%-2rem))] flex-col overflow-hidden rounded-3xl border bg-card shadow-xl">
      <div {...handleProps} className={`flex cursor-grab touch-none select-none items-center gap-2 border-b px-3.5 py-2.5 ${dragging ? 'cursor-grabbing' : ''}`}>
        <ListChecks className="size-4 text-emerald-600 dark:text-emerald-400" />
        <span className="flex-1 text-sm font-extrabold">Tasks</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold text-muted-foreground">{doneCount}/{items.length}</span>
        <button onClick={() => setExpanded(true)} aria-label="Expand tasks" title="Expand" className="flex size-7 items-center justify-center rounded-full hover:bg-muted">
          <Maximize2 className="size-3.5" />
        </button>
        <button onClick={onClose} aria-label="Remove tasks tool" className="flex size-7 items-center justify-center rounded-full hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2.5">
        {items.length === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">All clear — add your next study task below.</p>
        )}
        {items.map(it => row(it))}
      </div>

      <form onSubmit={add} className="flex items-center gap-2 border-t p-2.5">
        <input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="Add a task…"
          maxLength={120}
          className="min-w-0 flex-1 rounded-full bg-muted px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Add task"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-all active:scale-90 disabled:opacity-40"
        >
          <Plus className="size-4" />
        </button>
      </form>
    </div>
  )
}
