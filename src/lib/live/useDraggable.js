'use client'

// Makes a workspace tool panel float-draggable by its header.
// Usage: const panelRef = useRef(null); const { pos, handleProps } = useDraggable(panelRef)
// - Attach ref to the panel root and handleProps to the header.
// - Until first drag, `pos` is null and the panel keeps its CSS anchor
//   (top/right/bottom classes). Once dragged, apply panelStyle(pos):
//   { left, top, right:'auto', bottom:'auto' } so anchors don't fight.
// Drags start only outside buttons/inputs, clamp inside the parent
// (the workspace), and use pointer capture so fast moves keep tracking.
import { useRef, useState } from 'react'

export function panelStyleFor(pos) {
  return pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined
}

export function useDraggable(panelRef) {
  const [pos, setPos] = useState(null)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef(null)

  function onPointerDown(e) {
    if (e.button !== undefined && e.button > 0) return
    if (e.target.closest?.('button, input, textarea, label')) return
    const panel = panelRef.current
    if (!panel) return
    const parent = panel.parentElement
    if (!parent) return
    const pr = parent.getBoundingClientRect()
    const r = panel.getBoundingClientRect()
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      left: r.left - pr.left,
      top: r.top - pr.top,
      w: r.width,
      h: r.height,
      pw: pr.width,
      ph: pr.height,
    }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
  }

  function onPointerMove(e) {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (Math.hypot(dx, dy) < 3) return
    setDragging(true)
    const maxX = Math.max(0, d.pw - d.w)
    const maxY = Math.max(0, d.ph - d.h)
    setPos({
      x: Math.min(Math.max(0, d.left + dx), maxX),
      y: Math.min(Math.max(0, d.top + dy), maxY),
    })
  }

  function onPointerUp(e) {
    dragRef.current = null
    setDragging(false)
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch {}
  }

  return {
    pos,
    dragging,
    handleProps: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  }
}
