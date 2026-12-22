'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronRight, ClipboardList, Layers, PenLine, Trophy } from 'lucide-react'
import QuizSetupModal from '@/components/game/QuizSetupModal'
import LivePracticeCard from '@/components/live/LivePracticeCard'

// Practice = Quiz + Flashcards + Theory. One picker each, same flow.
// /games/* routes still exist in code — they just aren't shown here.
const MODES = {
  quiz: {
    title: 'QUIZ',
    blurb: 'Pick a course, pick topics, start answering',
    bg: 'linear-gradient(135deg, #059669, #0d9488)',
    Icon: ClipboardList,
    cta: 'Start',
    ctaText: 'text-emerald-900',
  },
  flashcards: {
    title: 'FLASHCARDS',
    blurb: 'Flip term-definition cards per topic',
    bg: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
    Icon: Layers,
    cta: 'Review',
    ctaText: 'text-violet-900',
  },
  theory: {
    title: 'THEORY',
    blurb: 'Type exam answers, get AI grading',
    bg: 'linear-gradient(135deg, #b45309, #f59e0b)',
    Icon: PenLine,
    cta: 'Write',
    ctaText: 'text-amber-900',
  },
}

export default function PracticePage() {
  const router = useRouter()
  const [mode, setMode] = useState(null)

  function startSel(sel) {
    const m = mode
    setMode(null)
    if (!m) return
    const slug = sel.course.toLowerCase().replace(/\s+/g, '')
    if (m === 'quiz') {
      if (sel.topics.length === 1) {
        router.push('/' + slug + '/' + encodeURIComponent(sel.topics[0]))
      } else {
        router.push('/courses/' + slug + '/quiz')
      }
    } else if (m === 'flashcards') {
      if (sel.topics.length === 1) {
        router.push('/courses/' + slug + '/flashcards?topic=' + encodeURIComponent(sel.topics[0]))
      } else {
        router.push('/courses/' + slug + '/flashcards')
      }
    } else if (m === 'theory') {
      router.push('/courses/' + slug + '/theory')
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pb-24 pt-6">
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold">Practice</h1>
        <p className="text-[11px] text-muted-foreground">Quiz · Flashcards · Theory — every run counts toward progress</p>
      </div>

      {Object.entries(MODES).map(([key, c]) => (
        <button
          key={key}
          onClick={() => setMode(key)}
          className="relative flex w-full flex-col items-start justify-between gap-1 overflow-hidden rounded-3xl p-5 text-left text-white shadow-lg transition-all active:scale-[0.98]"
          style={{ background: c.bg }}
        >
          <c.Icon className="pointer-events-none absolute -bottom-6 -right-6 size-40 text-white/10" strokeWidth={1.25} />
          <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/20">
            <c.Icon className="size-6" />
          </span>
          <span className="relative w-full min-w-0">
            <span className="block text-2xl font-black leading-none tracking-tight">{c.title}</span>
            <span className="mt-1.5 block max-w-[85%] truncate text-[13px] leading-snug text-white/80">{c.blurb}</span>
            <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold uppercase tracking-wide ${c.ctaText}`}>{c.cta} <ChevronRight className="size-4" /></span>
          </span>
        </button>
      ))}

      <LivePracticeCard />

      <Link href="/leaderboard" className="relative flex items-center gap-3 overflow-hidden rounded-3xl border bg-card p-4 shadow-md transition-colors hover:bg-muted/40">
        <Trophy className="pointer-events-none absolute -bottom-4 -right-4 size-28 text-muted-foreground/10" strokeWidth={1.5} />
        <span className="relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted">
          <Trophy className="size-5" />
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="block text-sm font-extrabold">Rankings</span>
          <span className="block truncate text-[11px] text-muted-foreground">60% quiz · 40% contributions</span>
        </span>
        <ChevronRight className="relative size-4 shrink-0 text-muted-foreground" />
      </Link>

      <QuizSetupModal
        open={!!mode}
        onClose={() => setMode(null)}
        onStart={startSel}
        mode={mode || 'quiz'}
        modeLabel={mode === 'flashcards' ? 'Flashcards' : mode === 'theory' ? 'Theory' : 'Quiz'}
        startLabel={mode === 'flashcards' ? 'Start Flashcards' : mode === 'theory' ? 'Start Theory' : 'Start Quiz'}
      />
    </div>
  )
}
