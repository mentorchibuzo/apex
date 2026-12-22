'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowUpRight, Lock, MapPin, MessageCircle, Send, X } from 'lucide-react'

// Time Share card: a chat message carrying where the sender is.
// Tapping it jumps the recipient to exactly that spot (their session
// auto-minimizes to the dock there, Meet-style).
function ShareCard({ m, onJump }) {
  return (
    <button
      onClick={() => onJump(m.share?.path)}
      className="w-full rounded-2xl border bg-card p-3 text-left shadow-sm transition-all hover:bg-muted/60 active:scale-[0.99]"
    >
      <span className="flex items-center gap-1.5">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-red-600 text-white">
          <MapPin className="size-3" />
        </span>
        <span className="truncate text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground">
          {m.mine ? 'You shared a spot' : `${m.authorName} shared a spot`}
        </span>
      </span>
      <span className="mt-1.5 block whitespace-pre-wrap text-sm">{m.text}</span>
      <span className="mt-2 flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1.5 text-[11px] font-bold">
        <span className="min-w-0 flex-1 truncate">{m.share?.label}</span>
        <span className="inline-flex shrink-0 items-center gap-0.5 font-extrabold text-primary">
          Go there <ArrowUpRight className="size-3.5" />
        </span>
      </span>
    </button>
  )
}

// Settings-gated session chat (mock transport in Phase 1).
// When the host turns chat off, the panel stays readable but the composer
// is replaced by the reason — Phase 2 enforces this server-side too.
export default function LiveChatPanel({ messages, canChat, onClose, onSend }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const bottomRef = useRef(null)

  function jump(path) {
    if (!path) return
    onClose?.()
    router.push(path)
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length])

  function submit(e) {
    e.preventDefault()
    const clean = text.trim()
    if (!clean) return
    onSend(clean)
    setText('')
  }

  return (
    <div className="absolute inset-x-3 bottom-24 z-30 mx-auto flex max-h-[52dvh] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-3xl border bg-background shadow-2xl sm:inset-x-auto sm:right-3 sm:mx-0">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <MessageCircle className="size-4" />
        <span className="flex-1 text-sm font-extrabold">Session chat</span>
        <button onClick={onClose} aria-label="Close chat" className="flex size-8 items-center justify-center rounded-full hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>

      <div className="min-h-[160px] flex-1 space-y-2 overflow-y-auto p-3">
        {messages.length === 0 && (
          <p className="py-8 text-center text-xs text-muted-foreground">Say hi to the room 👋</p>
        )}
        {messages.map(m => (m.kind === 'share' && m.share ? (
          <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className="w-[88%]">
              <ShareCard m={m} onJump={jump} />
            </div>
          </div>
        ) : (
          <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[82%] rounded-2xl px-3 py-2 ${m.mine ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
              {!m.mine && <p className="text-[10px] font-bold opacity-70">{m.authorName}</p>}
              <p className="whitespace-pre-wrap text-sm">{m.text}</p>
            </div>
          </div>
        )))}
        <div ref={bottomRef} />
      </div>

      {canChat ? (
        <form onSubmit={submit} className="flex items-center gap-2 border-t p-3">
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Message the session…"
            maxLength={1000}
            className="min-w-0 flex-1 rounded-full bg-muted px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Send message"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-all active:scale-95 disabled:opacity-40"
          >
            <Send className="size-4" />
          </button>
        </form>
      ) : (
        <div className="flex items-center gap-2 border-t px-4 py-3 text-xs font-semibold text-muted-foreground">
          <Lock className="size-3.5 shrink-0" /> Chat is off for this session (host setting)
        </div>
      )}
    </div>
  )
}
