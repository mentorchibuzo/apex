'use client'

import { useRef, useState } from 'react'
import { Backpack as BackpackIcon, FolderOpen, ListChecks, Presentation, StickyNote, Timer } from 'lucide-react'

// Vision-Pro-style backpack: one floating glass circle in the workspace.
// Click springs five tool circles out in an arc (staggered, slight
// overshoot), each with a label chip. Clicking a tool toggles that tool in
// the workspace and closes the fan; clicking the workspace closes the fan.
// Perfect arc, computed — never hand-placed: 5 tools on a quarter circle
// from straight-up (-90°) to straight-left (180°), equal 22.5° steps on a
// 140px radius. Neighbouring centers sit 2·140·sin(11.25°) ≈ 55px apart,
// so the 48px circles never overlap, and labels pushed radially outward
// (away from the fan) each get clear space.
const FAN_RADIUS = 140
const TOOL_DEFS = [
  { key: 'board', label: 'Whiteboard', Icon: Presentation, labelClass: 'bottom-full mb-2 left-1/2 -translate-x-1/2' },
  { key: 'note', label: 'Note', Icon: StickyNote, labelClass: 'bottom-full right-full mb-1 mr-1' },
  { key: 'resources', label: 'Resources', Icon: FolderOpen, labelClass: 'right-full mr-2 top-1/2 -translate-y-1/2' },
  { key: 'timer', label: 'Timer', Icon: Timer, labelClass: 'right-full mr-2 top-1/2 -translate-y-1/2' },
  { key: 'tasks', label: 'Tasks', Icon: ListChecks, labelClass: 'right-full mr-2 top-1/2 -translate-y-1/2' },
]
const TOOLS = TOOL_DEFS.map((t, i) => {
  const angle = (-90 - i * 22.5) * (Math.PI / 180)
  return { ...t, dx: FAN_RADIUS * Math.cos(angle), dy: FAN_RADIUS * Math.sin(angle) }
})

export default function Backpack({ active = {}, onToggleTool }) {
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  const [pos, setPos] = useState(null) // {x,y} top-left in workspace; null = default corner
  const wrapRef = useRef(null)
  const dragRef = useRef(null)
  const movedRef = useRef(false)

  function toggleFan() {
    // A drag ends with a click too — that click must not open the fan.
    if (movedRef.current) {
      movedRef.current = false
      return
    }
    setSeen(true)
    setOpen(v => !v)
  }

  // Floating = draggable: pointer-drag the FAB anywhere in the workspace
  // (clamped inside), a plain tap still opens/closes the fan.
  function onFabPointerDown(e) {
    if (e.button !== undefined && e.button > 0) return
    const wrap = wrapRef.current
    const parent = wrap?.parentElement
    if (!wrap || !parent) return
    const pr = parent.getBoundingClientRect()
    const r = wrap.getBoundingClientRect()
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      left: r.left - pr.left,
      top: r.top - pr.top,
      pw: pr.width,
      ph: pr.height,
    }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
  }

  function onFabPointerMove(e) {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!movedRef.current && Math.hypot(dx, dy) < 6) return
    if (!movedRef.current) {
      movedRef.current = true
      setOpen(false)
    }
    const maxX = Math.max(0, d.pw - 56)
    const maxY = Math.max(0, d.ph - 56)
    setPos({
      x: Math.min(Math.max(0, d.left + dx), maxX),
      y: Math.min(Math.max(0, d.top + dy), maxY),
    })
  }

  function onFabPointerUp(e) {
    dragRef.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch {}
  }

  function pick(key) {
    onToggleTool?.(key)
    setOpen(false)
  }

  return (
    <>
      {open && (
        <button
          aria-label="Close backpack tools"
          onClick={() => setOpen(false)}
          className="absolute inset-0 z-[5] cursor-default"
        />
      )}
      <div
        ref={wrapRef}
        className="absolute z-30 size-14"
        style={pos ? { left: pos.x, top: pos.y } : { right: 16, bottom: 16 }}
      >
        {/* Faint dotted guide on the exact arc the tool centers sit on */}
        <svg
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 h-0 w-0 overflow-visible text-foreground/25 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        >
          <path
            d={`M 0 ${-FAN_RADIUS} A ${FAN_RADIUS} ${FAN_RADIUS} 0 0 0 ${-FAN_RADIUS} 0`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="0.1 7"
          />
        </svg>
        {TOOLS.map((t, i) => {
          const isActive = !!active[t.key]
          return (
            <button
              key={t.key}
              onClick={() => pick(t.key)}
              aria-label={`${isActive ? 'Remove' : 'Add'} ${t.label}`}
              title={t.label}
              tabIndex={open ? 0 : -1}
              className={`absolute inset-0 m-auto flex size-12 items-center justify-center rounded-full border shadow-lg backdrop-blur transition-all duration-300 ease-out active:scale-90 ${
                isActive
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-white/40 bg-card/85 hover:bg-card'
              }`}
              style={{
                transform: open
                  ? `translate(${t.dx}px, ${t.dy}px) scale(1)`
                  : 'translate(0px, 0px) scale(0.35)',
                opacity: open ? 1 : 0,
                pointerEvents: open ? 'auto' : 'none',
                transitionDelay: open ? `${i * 45}ms` : `${(TOOLS.length - 1 - i) * 25}ms`,
                transitionTimingFunction: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
              }}
            >
              <t.Icon className="size-5" />
              <span
                className={`pointer-events-none absolute whitespace-nowrap rounded-full border bg-card/95 px-2 py-0.5 text-[10px] font-extrabold shadow transition-opacity duration-200 ${t.labelClass} ${open ? 'opacity-100' : 'opacity-0'}`}
                style={{ transitionDelay: open ? `${150 + i * 45}ms` : '0ms' }}
              >
                {t.label}{isActive ? ' · on' : ''}
              </span>
            </button>
          )
        })}

        <button
          onClick={toggleFan}
          onPointerDown={onFabPointerDown}
          onPointerMove={onFabPointerMove}
          onPointerUp={onFabPointerUp}
          onPointerCancel={onFabPointerUp}
          aria-label={open ? 'Close backpack tools' : 'Open backpack tools'}
          aria-expanded={open}
          title="Backpack — drag to move, tap for tools"
          className={`absolute inset-0 flex size-14 cursor-grab touch-none select-none items-center justify-center rounded-full border shadow-xl backdrop-blur transition-transform duration-300 active:cursor-grabbing ${
            open
              ? 'rotate-6 border-primary bg-primary text-primary-foreground'
              : 'border-white/40 bg-card/85 hover:bg-card'
          }`}
        >
          <BackpackIcon className="size-6" />
          {!seen && (
            <span className="absolute -right-0.5 -top-0.5 flex size-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
              <span className="relative inline-flex size-3 rounded-full bg-red-500 ring-2 ring-white" />
            </span>
          )}
        </button>
      </div>
    </>
  )
}
