'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Radio, Users } from 'lucide-react'
import { MOCK_MEMBERS } from '@/lib/live/mock-session'

// Practice entry point for Live Study Sessions (mock phase).
// Start drops straight into a session; Join takes a code to the same screen.
export default function LivePracticeCard() {
  const router = useRouter()
  const [joinOpen, setJoinOpen] = useState(false)
  const [code, setCode] = useState('')
  const studyingNow = MOCK_MEMBERS.length + 1

  function goJoin(e) {
    e.preventDefault()
    const clean = code.trim().toUpperCase()
    router.push(clean ? `/practice/live?code=${encodeURIComponent(clean)}` : '/practice/live')
  }

  return (
    <section className="relative w-full overflow-hidden rounded-3xl p-5 text-white shadow-lg"
      style={{ background: 'linear-gradient(135deg, #dc2626, #7f1d1d)' }}
    >
      <Radio className="pointer-events-none absolute -bottom-6 -right-6 size-40 text-white/10" strokeWidth={1.25} />
      <div className="relative flex items-center gap-2">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/20">
          <Radio className="size-6" />
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider">
          <span className="relative flex size-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-white" />
          </span>
          Live
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1 text-[10px] font-bold">
          <Users className="size-3" /> {studyingNow} studying now
        </span>
      </div>

      <div className="relative mt-3">
        <h2 className="text-2xl font-black leading-none tracking-tight">LIVE SESSION</h2>
        <p className="mt-1.5 max-w-[85%] truncate text-[13px] leading-snug text-white/80">
          Study together in a shared room — stay present, earn check-in points
        </p>
      </div>

      <div className="relative mt-3 flex items-center gap-2">
        <button
          onClick={() => router.push('/practice/live')}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-red-900 transition-all active:scale-[0.98]"
        >
          Start a session <ArrowRight className="size-4" />
        </button>
        <button
          onClick={() => setJoinOpen(v => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-white transition-all active:scale-[0.98]"
        >
          Join with code
        </button>
      </div>

      {joinOpen && (
        <form onSubmit={goJoin} className="relative mt-3 flex items-center gap-2">
          <input
            value={code}
            onChange={e => setCode(e.target.value)}
            placeholder="Session code — e.g. APEX-4721"
            autoFocus
            className="min-w-0 flex-1 rounded-full bg-white/15 px-4 py-2 text-sm font-bold uppercase placeholder:font-normal placeholder:normal-case placeholder:text-white/60 focus:bg-white/25 focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Join session"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-red-900 transition-all active:scale-95"
          >
            <ArrowRight className="size-4" />
          </button>
        </form>
      )}
    </section>
  )
}
