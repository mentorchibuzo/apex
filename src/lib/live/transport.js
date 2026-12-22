'use client'

// Live-session transport adapter.
//
// UI components only ever consume this hook's return shape:
//   { members, messages, elapsedSec, sendMessage(text), awardSelfPoints(n) }
// Phase 1 backs it with MockTransport (local state + simulated presence).
// Phase 2 will back the same shape with PollingTransport
// (GET /api/live/sessions/[id]/state + heartbeat POSTs, mirroring the group
// live pattern in /api/spaces/[id]/live), and Phase 3 optionally with a
// Durable-Object WebSocket — components must not change for either swap.
import { useEffect, useRef, useState } from 'react'
import { MOCK_ACTIVITY_POOL, MOCK_INCOMING_LINES, MOCK_MEMBERS, MOCK_MESSAGES } from './mock-session'

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}

export function useMockLiveTransport(selfSummary, enabled = true, resetKey = 0, initialElapsedSec = 0) {
  const [members, setMembers] = useState(() => [
    { ...selfSummary, points: 0 },
    ...MOCK_MEMBERS,
  ])
  const [messages, setMessages] = useState(MOCK_MESSAGES)
  const [elapsedSec, setElapsedSec] = useState(initialElapsedSec)
  const seqRef = useRef(100)
  const tickRef = useRef(0)
  const lineRef = useRef(0)

  // Reset for a fresh session when the provider ends one (resetKey bump).
  // State-level reset — NOT a remount — so the session page's own mount
  // effects can't accidentally restart a just-ended session.
  useEffect(() => {
    if (!resetKey) return
    setMembers([{ ...selfSummary, points: 0 }, ...MOCK_MEMBERS])
    setMessages(MOCK_MESSAGES)
    setElapsedSec(0)
    tickRef.current = 0
    lineRef.current = 0
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  // Keep the self tile in sync once auth user loads (name/email).
  useEffect(() => {
    setMembers(prev => prev.map(m =>
      m.id === 'self' ? { ...m, name: selfSummary.name, email: selfSummary.email } : m
    ))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selfSummary.name, selfSummary.email])

  // Session clock (only ticks while a session is active — the provider
  // mounts this in the root layout, so it must idle cheaply on other pages).
  useEffect(() => {
    if (!enabled) return undefined
    const t = setInterval(() => setElapsedSec(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [enabled])

  // Simulated presence: mock members change activity (and occasionally say
  // something) so the strip behaves like the real thing will with polling.
  useEffect(() => {
    if (!enabled) return undefined
    const t = setInterval(() => {
      tickRef.current += 1
      setMembers(prev => {
        const others = prev.filter(m => m.id !== 'self')
        if (!others.length) return prev
        const target = pick(others)
        let next = pick(MOCK_ACTIVITY_POOL)
        if (next.label === target.activity?.label) next = pick(MOCK_ACTIVITY_POOL)
        return prev.map(m => (m.id === target.id ? { ...m, activity: next } : m))
      })
      if (tickRef.current % 3 === 0) {
        const author = pick(MOCK_MEMBERS)
        const text = MOCK_INCOMING_LINES[lineRef.current % MOCK_INCOMING_LINES.length]
        lineRef.current += 1
        seqRef.current += 1
        setMessages(prev => [...prev, {
          id: `mock-in-${seqRef.current}`,
          authorName: author.name,
          authorEmail: author.email,
          mine: false,
          kind: 'text',
          text,
        }])
      }
    }, 8000)
    return () => clearInterval(t)
  }, [enabled])

  function sendMessage(text) {
    const clean = String(text || '').trim()
    if (!clean) return
    seqRef.current += 1
    setMessages(prev => [...prev, {
      id: `mock-out-${seqRef.current}`,
      authorName: selfSummary.name,
      authorEmail: selfSummary.email,
      mine: true,
      kind: 'text',
      text: clean.slice(0, 1000),
    }])
  }

  // Time Share: a chat message carrying where the sender is right now
  // ({label, path}) so the chat card can jump recipients to that spot.
  function sendShareMessage(text, share) {
    const clean = String(text || '').trim()
    if (!clean || !share?.path) return
    seqRef.current += 1
    setMessages(prev => [...prev, {
      id: `mock-share-${seqRef.current}`,
      authorName: selfSummary.name,
      authorEmail: selfSummary.email,
      mine: true,
      kind: 'share',
      text: clean.slice(0, 280),
      share: { label: String(share.label || 'Shared a spot').slice(0, 80), path: String(share.path).slice(0, 200) },
    }])
  }

  function awardSelfPoints(n) {
    if (!n) return
    setMembers(prev => prev.map(m => (m.id === 'self' ? { ...m, points: (m.points || 0) + n } : m)))
  }

  return { members, messages, elapsedSec, sendMessage, sendShareMessage, awardSelfPoints }
}
