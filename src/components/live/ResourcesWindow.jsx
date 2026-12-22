'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  BookOpen, ChevronRight, ClipboardList, FolderOpen, Layers,
  Maximize2, Minimize2, PenLine, Search, X,
} from 'lucide-react'
import { MOCK_RESOURCES } from '@/lib/live/mock-session'
import { panelStyleFor, useDraggable } from '@/lib/live/useDraggable'

// Backpack resources window: small docked card above the backpack by
// default; click expand for a searchable big window over the workspace.
// Rows deep-link into the real app sections (Phase 2: user's real library).
const KIND_ICONS = {
  quiz: ClipboardList,
  reading: BookOpen,
  theory: PenLine,
  flashcards: Layers,
  library: FolderOpen,
}

function ResourceRow({ resource, onGo }) {
  const Icon = KIND_ICONS[resource.kind] || FolderOpen
  return (
    <button
      onClick={() => onGo(resource.href)}
      className="flex w-full items-center gap-2.5 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-muted"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-bold leading-tight">{resource.title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{resource.subtitle}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

export default function ResourcesWindow({ onClose, zIndex, onRaise }) {
  const panelRef = useRef(null)
  const { pos, dragging, handleProps } = useDraggable(panelRef)
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')

  function go(href) {
    setExpanded(false)
    router.push(href)
  }

  const filtered = query.trim()
    ? MOCK_RESOURCES.filter(r => `${r.title} ${r.subtitle}`.toLowerCase().includes(query.trim().toLowerCase()))
    : MOCK_RESOURCES

  if (expanded) {
    // Expanded = natural fullscreen of the workspace: fills the whole
    // workspace edge-to-edge (clipped by its rounded corners), no modal
    // card floating over a backdrop.
    return (
      <div className="absolute inset-0 z-40 flex flex-col bg-card">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <FolderOpen className="size-4 shrink-0" />
          <span className="flex-1 text-sm font-extrabold">Your resources</span>
          <button onClick={() => setExpanded(false)} aria-label="Shrink resources window" className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
            <Minimize2 className="size-4" />
          </button>
          <button onClick={onClose} aria-label="Close resources" className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-4 pb-1 pt-3">
          <label className="flex items-center gap-2 rounded-full bg-muted px-3.5 py-2">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search your resources…"
              autoFocus
              className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
            />
          </label>
        </div>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-3">
          {filtered.length === 0 && (
            <p className="py-8 text-center text-xs text-muted-foreground">No resources match “{query}”.</p>
          )}
          {filtered.map(r => <ResourceRow key={r.id} resource={r} onGo={go} />)}
        </div>
        <p className="border-t px-4 py-2.5 text-center text-[10px] font-semibold text-muted-foreground">
          Tap a resource to open it — your session keeps running.
        </p>
      </div>
    )
  }

  return (
    <div ref={panelRef} onPointerDownCapture={onRaise} style={{ ...panelStyleFor(pos), zIndex }} className="absolute bottom-24 right-4 flex max-h-[52%] w-[min(270px,calc(100%-2rem))] flex-col overflow-hidden rounded-3xl border bg-card shadow-xl">
      <div {...handleProps} className={`flex cursor-grab touch-none select-none items-center gap-2 border-b px-3.5 py-2.5 ${dragging ? 'cursor-grabbing' : ''}`}>
        <FolderOpen className="size-4 shrink-0" />
        <span className="flex-1 text-sm font-extrabold">Resources</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold text-muted-foreground">{MOCK_RESOURCES.length}</span>
        <button onClick={() => { setExpanded(true); setQuery('') }} aria-label="Expand resources window" title="Expand" className="flex size-7 items-center justify-center rounded-full hover:bg-muted">
          <Maximize2 className="size-3.5" />
        </button>
        <button onClick={onClose} aria-label="Close resources" className="flex size-7 items-center justify-center rounded-full hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        {MOCK_RESOURCES.slice(0, 4).map(r => <ResourceRow key={r.id} resource={r} onGo={go} />)}
      </div>
      <button
        onClick={() => setExpanded(true)}
        className="border-t px-3.5 py-2 text-center text-[11px] font-extrabold uppercase tracking-wide text-primary transition-colors hover:bg-muted/60"
      >
        See all resources
      </button>
    </div>
  )
}
