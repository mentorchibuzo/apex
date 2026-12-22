'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react'
import { toast } from 'sonner'
import { panelStyleFor, useDraggable } from '@/lib/live/useDraggable'

const PRESETS = [15, 25, 45]

function clock(sec) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

// Backpack focus-timer tool: pick 15/25/45, run it, done. Local in Phase 1.
export default function TimerTool({ onClose, zIndex, onRaise }) {
  const panelRef = useRef(null)
  const { pos, dragging, handleProps } = useDraggable(panelRef)
  const [minutes, setMinutes] = useState(25)
  const [left, setLeft] = useState(25 * 60)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    if (!running) return undefined
    const t = setInterval(() => {
      setLeft(s => {
        if (s <= 1) {
          setRunning(false)
          toast.success('Timer done — take a breath')
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(t)
  }, [running])

  function pick(min) {
    setMinutes(min)
    setLeft(min * 60)
    setRunning(false)
  }

  return (
    <div ref={panelRef} onPointerDownCapture={onRaise} style={{ ...panelStyleFor(pos), zIndex }} className="absolute bottom-4 left-4 w-[min(230px,calc(100%-2rem))] overflow-hidden rounded-3xl border bg-card shadow-xl">
      <div {...handleProps} className={`flex cursor-grab touch-none select-none items-center gap-2 px-3.5 pt-3 ${dragging ? 'cursor-grabbing' : ''}`}>
        <Timer className="size-4 text-primary" />
        <span className="flex-1 text-sm font-extrabold">Focus timer</span>
        <button onClick={onClose} aria-label="Remove timer tool" className="flex size-7 items-center justify-center rounded-full hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>
      <p className="px-3.5 pt-1 text-center text-4xl font-black tabular-nums tracking-tight">{clock(left)}</p>
      <div className="flex items-center justify-center gap-1.5 px-3.5 pt-2">
        {PRESETS.map(min => (
          <button
            key={min}
            onClick={() => pick(min)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold transition-all active:scale-95 ${minutes === min ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70'}`}
          >
            {min}m
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-2 px-3.5 pb-3.5 pt-2.5">
        <button
          onClick={() => setRunning(r => !r)}
          aria-label={running ? 'Pause timer' : 'Start timer'}
          className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow transition-all active:scale-90"
        >
          {running ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
        </button>
        <button
          onClick={() => { setLeft(minutes * 60); setRunning(false) }}
          aria-label="Reset timer"
          className="flex size-10 items-center justify-center rounded-full border transition-all hover:bg-muted active:scale-90"
        >
          <RotateCcw className="size-4" />
        </button>
      </div>
    </div>
  )
}
