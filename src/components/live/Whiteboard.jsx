'use client'

import { useEffect, useRef, useState } from 'react'
import { Eraser, Pencil, Trash2, Undo2, X } from 'lucide-react'

// Session whiteboard: fills the massive workspace. Local-only in Phase 1 —
// strokes are kept in a list ({color,width,erase,points}) and redrawn whole
// on resize/undo/clear, which is exactly the shape Phase 2 will sync over
// the live transport. Pen, eraser, colors, undo, clear.
const COLORS = [
  { value: '#111827', label: 'Ink' },
  { value: '#dc2626', label: 'Red' },
  { value: '#2563eb', label: 'Blue' },
  { value: '#059669', label: 'Green' },
  { value: '#d97706', label: 'Amber' },
]

// Optional workspace tool: the shell mounts it only when the user adds it,
// and the toolbar X removes it ("I'm done with the board"). Re-adding later
// starts a fresh, blank board.
export default function Whiteboard({ onClose }) {
  const canvasRef = useRef(null)
  const strokesRef = useRef([])
  const currentRef = useRef(null)
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 })
  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState(COLORS[0].value)
  const [hasStrokes, setHasStrokes] = useState(false)

  function drawStroke(ctx, stroke) {
    const pts = stroke.points
    if (!pts.length) return
    ctx.save()
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over'
    ctx.strokeStyle = stroke.erase ? 'rgba(0,0,0,1)' : stroke.color
    ctx.lineWidth = stroke.width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(pts[0].x, pts[0].y)
    if (pts.length === 1) ctx.lineTo(pts[0].x + 0.01, pts[0].y + 0.01)
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
    ctx.stroke()
    ctx.restore()
  }

  function drawAll() {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const { w, h, dpr } = sizeRef.current
    if (!ctx || !w || !h) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    for (const stroke of strokesRef.current) drawStroke(ctx, stroke)
  }

  // Fit the canvas to its box (HiDPI-aware) and redraw on resize —
  // e.g. when the side people panel opens/closes and the workspace resizes.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    function fit() {
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (!w || !h) return
      const dpr = window.devicePixelRatio || 1
      sizeRef.current = { w, h, dpr }
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      drawAll()
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(canvas)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function posOf(e) {
    const rect = canvasRef.current.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button > 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    try { canvas.setPointerCapture(e.pointerId) } catch {}
    const stroke = {
      color,
      width: tool === 'eraser' ? 20 : 3,
      erase: tool === 'eraser',
      points: [posOf(e)],
    }
    currentRef.current = stroke
    strokesRef.current.push(stroke)
    setHasStrokes(true)
    drawAll()
  }

  function onPointerMove(e) {
    const stroke = currentRef.current
    const canvas = canvasRef.current
    if (!stroke || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const p = posOf(e)
    const prev = stroke.points[stroke.points.length - 1]
    stroke.points.push(p)
    // Draw just the new segment (whole-stroke redraw happens on resize/undo).
    ctx.save()
    ctx.setTransform(sizeRef.current.dpr, 0, 0, sizeRef.current.dpr, 0, 0)
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over'
    ctx.strokeStyle = stroke.erase ? 'rgba(0,0,0,1)' : stroke.color
    ctx.lineWidth = stroke.width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(prev.x, prev.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    ctx.restore()
  }

  function endStroke() {
    currentRef.current = null
  }

  function undo() {
    strokesRef.current.pop()
    setHasStrokes(strokesRef.current.length > 0)
    drawAll()
  }

  function clear() {
    strokesRef.current = []
    currentRef.current = null
    setHasStrokes(false)
    drawAll()
  }

  return (
    <div className="absolute inset-0 bg-white">
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        className={`absolute inset-0 block h-full w-full touch-none ${tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'}`}
      />

      {/* Quiet board tools, floating top-left inside the workspace */}
      <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-1 overflow-x-auto rounded-full border bg-card/90 p-1 shadow-md backdrop-blur">
        {COLORS.map(c => (
          <button
            key={c.value}
            onClick={() => { setColor(c.value); setTool('pen') }}
            aria-label={`${c.label} pen`}
            title={c.label}
            className={`size-6 shrink-0 rounded-full transition-all active:scale-90 ${tool === 'pen' && color === c.value ? 'ring-2 ring-primary ring-offset-1 ring-offset-card' : ''}`}
            style={{ background: c.value }}
          />
        ))}
        <span className="mx-0.5 h-5 w-px bg-border" />
        <button
          onClick={() => setTool('pen')}
          aria-label="Pen"
          title="Pen"
          className={`flex size-8 shrink-0 items-center justify-center rounded-full transition-all active:scale-90 ${tool === 'pen' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
        >
          <Pencil className="size-4" />
        </button>
        <button
          onClick={() => setTool('eraser')}
          aria-label="Eraser"
          title="Eraser"
          className={`flex size-8 shrink-0 items-center justify-center rounded-full transition-all active:scale-90 ${tool === 'eraser' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
        >
          <Eraser className="size-4" />
        </button>
        <button
          onClick={undo}
          disabled={!hasStrokes}
          aria-label="Undo stroke"
          title="Undo"
          className="flex size-8 shrink-0 items-center justify-center rounded-full transition-all hover:bg-muted active:scale-90 disabled:opacity-35"
        >
          <Undo2 className="size-4" />
        </button>
        <button
          onClick={clear}
          disabled={!hasStrokes}
          aria-label="Clear whiteboard"
          title="Clear board"
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-red-600 transition-all hover:bg-red-500/10 active:scale-90 disabled:opacity-35 dark:text-red-400"
        >
          <Trash2 className="size-4" />
        </button>
        {onClose && (
          <>
            <span className="mx-0.5 h-5 w-px shrink-0 bg-border" />
            <button
              onClick={onClose}
              aria-label="Remove whiteboard"
              title="Remove board"
              className="flex size-8 shrink-0 items-center justify-center rounded-full transition-all hover:bg-red-500/10 active:scale-90"
            >
              <X className="size-4" />
            </button>
          </>
        )}
      </div>

      {!hasStrokes && (
        <p className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center text-center text-sm font-bold text-neutral-400">
          Draw on the whiteboard
        </p>
      )}
    </div>
  )
}
