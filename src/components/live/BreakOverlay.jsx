'use client'

import { Coffee } from 'lucide-react'

// Break blockout: covers the workspace only (controls stay reachable),
// counts down, then the session resumes focus. Phase 2: host/server-driven.
export default function BreakOverlay({ secondsLeft, label, onEnd }) {
  return (
    <div className="absolute inset-0 z-[35] flex flex-col items-center justify-center gap-2 rounded-none bg-background/85 p-6 text-center backdrop-blur-sm sm:rounded-[2rem]">
      <span className="flex size-14 items-center justify-center rounded-full bg-amber-500/15">
        <Coffee className="size-7 text-amber-600 dark:text-amber-400" />
      </span>
      <p className="text-lg font-black">Break time</p>
      <p className="text-3xl font-black tabular-nums tracking-tight">{label}</p>
      <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
        Stretch, get water, look away from the screen. The workspace stays blocked until focus resumes.
      </p>
      {onEnd && (
        <button
          onClick={onEnd}
          className="mt-2 rounded-full bg-primary px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-primary-foreground transition-all active:scale-[0.98]"
        >
          End break
        </button>
      )}
    </div>
  )
}
