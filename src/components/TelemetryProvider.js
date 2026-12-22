'use client'

import { useEffect, useRef } from 'react'
import { trackRageClick, trackRuntimeError } from '@/lib/telemetry'

export default function TelemetryProvider() {
  const rageRef = useRef({ x: 0, y: 0, count: 0, lastTime: 0, element: null })

  useEffect(() => {
    // ── 1. Rage Clicks ──
    const handlePointerDown = (e) => {
      const now = Date.now()
      const sameElement = e.target === rageRef.current.element
      const sameCoords = Math.abs(e.clientX - rageRef.current.x) <= 4 && Math.abs(e.clientY - rageRef.current.y) <= 4
      const fastEnough = now - rageRef.current.lastTime <= 600

      if (sameElement && sameCoords && fastEnough) {
        rageRef.current.count++
        if (rageRef.current.count >= 3) {
          const sel = e.target.tagName +
            (e.target.id ? '#' + e.target.id : '') +
            (e.target.className && typeof e.target.className === 'string' ? '.' + e.target.className.split(' ')[0] : '')
          trackRageClick({
            target_element_selector: sel,
            click_coordinates: `(${Math.round(e.clientX)}, ${Math.round(e.clientY)})`,
          })
          rageRef.current.count = 0
        }
      } else {
        rageRef.current = { x: e.clientX, y: e.clientY, count: 1, lastTime: now, element: e.target }
      }
    }

    // NOTE: no global fetch wrapper by design — wrapping window.fetch adds
    // overhead to every request app-wide. Beacon tracking (sendBeacon)
    // in lib/tracking.js stays as-is; it never blocks rendering.

    // ── 3. Unhandled Runtime Crashes ──
    // Deduped: the same error firing in a loop (e.g. a broken render)
    // must not flood telemetry and bury the distinct crashes.
    const lastReport = { key: '', at: 0 }
    const report = (message, stack) => {
      const key = `${message}|${window.location.pathname}`
      const now = Date.now()
      if (key === lastReport.key && now - lastReport.at < 10000) return
      lastReport.key = key
      lastReport.at = now
      trackRuntimeError({ error_message: message, stack_trace: stack || '', active_view: window.location.pathname })
    }

    const handleError = (e) => {
      // Resource-load failures (img/script 404s) aren't app crashes.
      if (e.target && e.target !== window) return
      report(e.message || e.error?.message || 'unknown', e.error?.stack || '')
    }

    const handleRejection = (event) => {
      report(event.reason?.message || 'Unhandled Promise Rejection', event.reason?.stack || '')
    }

    window.addEventListener('pointerdown', handlePointerDown, { capture: true })
    window.addEventListener('error', handleError)
    window.addEventListener('unhandledrejection', handleRejection)

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true })
      window.removeEventListener('error', handleError)
      window.removeEventListener('unhandledrejection', handleRejection)
    }
  }, [])

  return null
}
