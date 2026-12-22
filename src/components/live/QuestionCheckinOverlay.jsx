'use client'

import { useState } from 'react'
import { Check, Lock, X } from 'lucide-react'

// Compulsory check-in: locks the whole session (rendered above everything,
// incl. controls) until the user answers. Correct = +points and unlock;
// wrong = shows the correct answer, then unlocks. Phase 2 awards via the
// coin ledger server-side, once per user per check-in.
export default function QuestionCheckinOverlay({ question, onAnswered, onContinue }) {
  const [picked, setPicked] = useState(null)
  const answered = picked !== null
  const correct = picked === question.answerIndex

  function choose(i) {
    if (answered) return
    setPicked(i)
    onAnswered(i === question.answerIndex)
  }

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background/95 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border bg-card p-5 shadow-2xl">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
            <Lock className="size-3" /> Check-in
          </span>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
            +{question.points} pts
          </span>
        </div>

        <h2 className="mt-3 text-lg font-black leading-snug">{question.stem}</h2>
        <p className="mt-1 text-[11px] text-muted-foreground">Answer to continue — the session is locked until you do.</p>

        <div className="mt-4 space-y-2">
          {question.options.map((opt, i) => {
            const isCorrect = i === question.answerIndex
            const isPicked = i === picked
            let cls = 'border hover:bg-muted/60'
            if (answered && isCorrect) cls = 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            else if (answered && isPicked) cls = 'border-red-500 bg-red-500/10 text-red-700 dark:text-red-300'
            else if (answered) cls = 'border opacity-60'
            return (
              <button
                key={opt}
                onClick={() => choose(i)}
                disabled={answered}
                className={`flex w-full items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left text-sm font-semibold transition-all active:scale-[0.99] ${cls}`}
              >
                <span>{opt}</span>
                {answered && isCorrect && <Check className="size-4 shrink-0" />}
                {answered && isPicked && !isCorrect && <X className="size-4 shrink-0" />}
              </button>
            )
          })}
        </div>

        {answered && (
          <div className="mt-4">
            <p className={`text-sm font-bold ${correct ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
              {correct ? `Correct — +${question.points} points in this session.` : 'Not quite — the correct answer is highlighted. No points this time.'}
            </p>
            <button
              onClick={onContinue}
              className="mt-3 w-full rounded-full bg-primary px-4 py-2.5 text-xs font-extrabold uppercase tracking-wide text-primary-foreground transition-all active:scale-[0.98]"
            >
              Continue session
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
