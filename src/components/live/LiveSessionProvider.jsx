'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { formatElapsed } from '@/lib/live-lecture'
import { useMockLiveTransport } from '@/lib/live/transport'
import LiveFloatingDock from '@/components/live/LiveFloatingDock'

// LiveSessionProvider — the Meet trick, web edition: the session does NOT
// live in the session page. It lives here, mounted in the root layout, so
// navigating away from /practice/live never unmounts it. Leaving the
// session page auto-minimizes it into the floating dock (still live,
// timer running, members present); Expand jumps back to the session page
// from anywhere, Leave ends it from anywhere. (Meet mobile uses the OS
// picture-in-picture bubble for the same effect across apps; ours floats
// across the whole Apex site.)
// Mock transport for now; Phase 2 swaps the hook inside, same context.
const LiveSessionContext = createContext(null)

export function useLiveSession() {
  const ctx = useContext(LiveSessionContext)
  if (!ctx) throw new Error('useLiveSession must be used inside <LiveSessionProvider>')
  return ctx
}

// Persistence: in-memory state alone dies on any full reload / hard
// navigation / layout remount (dev HMR included), taking the dock with
// it. Mirroring {active,minimized,code,startedAt} into sessionStorage
// (per-tab, like a call in progress) and restoring on mount makes the
// dock survive all of those; elapsed is derived from startedAt so the
// timer continues across a reload instead of restarting at 0:00.
const STORAGE_KEY = 'apex-live-session'

function readStoredSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.active !== true) return null
    return {
      active: true,
      minimized: !!parsed.minimized,
      code: parsed.code || null,
      startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : null,
    }
  } catch {
    return null
  }
}

function writeStoredSession(value) {
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {}
}

// Transport state resets via resetKey (state-level, no remount — remounting
// would also remount the session page and its mount effect would restart
// a just-ended session).
function TransportInner({ active, minimized, code, startedAt, resetKey, startSession, endSession, setMinimized, minimizeIfActive, children }) {
  const router = useRouter()
  const pathname = usePathname()
  const [user, setUser] = useState(null)

  useEffect(() => { setUser(getUser()) }, [])

  const selfSummary = useMemo(() => ({
    id: 'self',
    name: user?.name || 'You',
    email: user?.email || 'you@apex.local',
    activity: { kind: 'live', label: 'Hosting this session' },
    isHost: true,
  }), [user])

  // Auto-minimize driven by the pathname itself (in addition to the
  // session page's unmount cleanup): wherever the user wanders outside
  // /practice/live while a session is active, it becomes the dock.
  useEffect(() => {
    if (active && pathname && !pathname.startsWith('/practice/live')) setMinimized(true)
  }, [active, pathname, setMinimized])

  const transport = useMockLiveTransport(
    selfSummary,
    active,
    resetKey,
    startedAt ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000)) : 0
  )
  const { members, elapsedSec, sendShareMessage } = transport

  function expandDock() {
    setMinimized(false)
    if (!pathname?.startsWith('/practice/live')) {
      router.push(code ? `/practice/live?code=${encodeURIComponent(code)}` : '/practice/live')
    }
  }

  function leaveDock() {
    endSession()
    if (pathname?.startsWith('/practice/live')) router.push('/practice')
  }

  const value = useMemo(() => ({
    active,
    minimized,
    code,
    startSession,
    endSession,
    setMinimized,
    minimizeIfActive,
    ...transport,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [active, minimized, code, startSession, endSession, setMinimized, minimizeIfActive, members, elapsedSec, transport.messages])

  return (
    <LiveSessionContext.Provider value={value}>
      {children}
      {active && minimized && (
        <LiveFloatingDock
          elapsedLabel={formatElapsed(elapsedSec)}
          onExpand={expandDock}
          onLeave={leaveDock}
          onShare={(text, share) => sendShareMessage(text, share)}
        />
      )}
    </LiveSessionContext.Provider>
  )
}

export default function LiveSessionProvider({ children }) {
  const [initial] = useState(readStoredSession)
  const [active, setActive] = useState(initial?.active ?? false)
  const [minimized, setMinimizedState] = useState(initial?.minimized ?? false)
  const [code, setCode] = useState(initial?.code ?? null)
  const [startedAt, setStartedAt] = useState(initial?.startedAt ?? null)
  const [seq, setSeq] = useState(0)
  const activeRef = useRef(initial?.active ?? false)
  const minimizedRef = useRef(initial?.minimized ?? false)

  const setMinimized = useCallback((v) => {
    minimizedRef.current = v
    setMinimizedState(v)
  }, [])

  const startSession = useCallback((nextCode) => {
    if (activeRef.current) return
    activeRef.current = true
    minimizedRef.current = false
    setCode(nextCode || null)
    setStartedAt(Date.now())
    setMinimizedState(false)
    setActive(true)
  }, [])

  const endSession = useCallback(() => {
    activeRef.current = false
    minimizedRef.current = false
    setActive(false)
    setMinimizedState(false)
    setCode(null)
    setStartedAt(null)
    setSeq(s => s + 1)
  }, [])

  // Called by the session page on unmount: navigating away (back button,
  // tab switch, deep link) becomes a minimize, never a disconnect.
  const minimizeIfActive = useCallback(() => {
    if (activeRef.current) {
      minimizedRef.current = true
      setMinimizedState(true)
    }
  }, [])

  // Mirror to sessionStorage so reloads/remounts restore instead of reset.
  useEffect(() => {
    writeStoredSession(active ? { active: true, minimized, code, startedAt } : null)
  }, [active, minimized, code, startedAt])

  return (
    <TransportInner
      resetKey={seq}
      active={active}
      minimized={minimized}
      code={code}
      startedAt={startedAt}
      startSession={startSession}
      endSession={endSession}
      setMinimized={setMinimized}
      minimizeIfActive={minimizeIfActive}
    >
      {children}
    </TransportInner>
  )
}
