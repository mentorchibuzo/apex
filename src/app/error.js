'use client'

import { useEffect, useRef } from 'react'
import { trackRuntimeError } from '@/lib/telemetry'

// Route-level error boundary: a render crash in any page used to unmount
// the whole app (white screen — the screenshots users keep sending).
// Now the user gets a recovery screen, the crash is reported to
// telemetry once, and stale-chunk failures (old cached shell pointing
// at deleted deploy chunks) self-heal with one reload.
export default function ErrorBoundary({ error, reset }) {
  const reported = useRef(false)

  useEffect(() => {
    if (reported.current) return
    reported.current = true
    try {
      trackRuntimeError({
        error_message: error?.message || 'Render error',
        stack_trace: error?.stack || '',
        active_view: typeof window !== 'undefined' ? window.location.pathname : '',
      })
    } catch {}
    if (/loading chunk|chunkloaderror|dynamically imported module/i.test(error?.message || '')) {
      try {
        const key = 'apex_chunk_reload_at'
        const last = Number(sessionStorage.getItem(key) || 0)
        if (Date.now() - last > 60000) {
          sessionStorage.setItem(key, String(Date.now()))
          window.location.reload()
        }
      } catch {}
    }
  }, [error])

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-red-500/10 text-2xl" aria-hidden="true">⚠️</span>
      <h1 className="text-lg font-extrabold">Something went wrong</h1>
      <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
        This page hit an error. Your progress is saved — try again, and if it keeps happening, force-refresh the app.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <button onClick={() => reset()} className="rounded-full bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]">
          Try again
        </button>
        <a href="/" className="rounded-full border px-5 py-2.5 text-sm font-extrabold transition-colors hover:bg-muted">
          Go home
        </a>
      </div>
    </div>
  )
}
