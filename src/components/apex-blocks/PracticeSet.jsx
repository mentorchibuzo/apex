'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { ListChecks, Check, X, RotateCcw, Sparkles, Trophy } from 'lucide-react';

// On-demand practice set generated from real past questions. One at a
// time, instant feedback per answer, score at the end.
export default function PracticeSet({ block, onSend }) {
  const items = Array.isArray(block?.items) ? block.items : [];
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState({}); // idx -> chosen option index
  const [finished, setFinished] = useState(false);

  if (!items.length) return null;

  const answeredCount = Object.keys(answers).length;
  const score = items.reduce((n, it, i) => n + (answers[i] === it.answer ? 1 : 0), 0);
  const pct = Math.round((answeredCount / items.length) * 100);

  const reset = () => { setIdx(0); setAnswers({}); setFinished(false); };

  if (finished) {
    const finalPct = Math.round((score / items.length) * 100);
    return (
      <div className="overflow-hidden rounded-2xl border bg-card p-5 text-center sm:p-6">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Trophy className="size-6" />
        </span>
        <p className="mt-3 text-lg font-extrabold">{score}/{items.length} correct</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {finalPct >= 80 ? 'Excellent — this set is locked in. 🎉'
            : finalPct >= 50 ? 'Good progress — review the ones you missed and run it again.'
            : 'Tough set — re-run it, then tap a topic in the outline and I’ll teach the gaps.'}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" onClick={reset} className="flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition-all hover:bg-muted active:scale-95">
            <RotateCcw className="size-3.5" /> Retry set
          </button>
          <button
            type="button"
            onClick={() => onSend?.(block.courseCode ? `Practice set in ${block.courseCode}` : 'Practice set')}
            className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-95"
          >
            <Sparkles className="size-3.5" /> New set
          </button>
        </div>
      </div>
    );
  }

  const item = items[idx];
  const chosen = answers[idx];
  const isAnswered = chosen !== undefined;
  const letters = ['A', 'B', 'C', 'D', 'E'];

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-center gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ListChecks className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || 'Practice set'}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Question {idx + 1} of {items.length} · Score {score}/{answeredCount}
          </p>
        </div>
      </div>

      <div className="h-1.5 bg-muted">
        <motion.div
          className="h-full bg-primary"
          initial={{ width: '0%' }}
          animate={{ width: `${pct}%` }}
          transition={{ type: 'spring', stiffness: 120, damping: 22 }}
        />
      </div>

      <div className="p-4 sm:p-5">
        <motion.div key={idx} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          {item.topic && (
            <span className="mb-2 inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground">
              {item.topic}
            </span>
          )}
          <p className="text-sm font-bold leading-relaxed sm:text-[15px]">{item.question}</p>

          <div className="mt-3 space-y-2">
            {item.options.map((opt, i) => {
              const isCorrect = i === item.answer;
              const isChosen = i === chosen;
              let cls = 'border hover:border-primary/50 hover:bg-muted/60';
              if (isAnswered && isCorrect) cls = 'border-emerald-500 bg-emerald-500/10';
              else if (isAnswered && isChosen) cls = 'border-red-500 bg-red-500/10';
              else if (isAnswered) cls = 'border opacity-60';
              return (
                <button
                  key={i}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => setAnswers(prev => ({ ...prev, [idx]: i }))}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm transition-all ${cls}`}
                >
                  <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
                    isAnswered && isCorrect ? 'bg-emerald-500 text-white' : isAnswered && isChosen ? 'bg-red-500 text-white' : 'bg-muted'
                  }`}>
                    {isAnswered && isCorrect ? <Check className="size-3.5" /> : isAnswered && isChosen ? <X className="size-3.5" /> : letters[i]}
                  </span>
                  <span className="min-w-0 flex-1">{opt}</span>
                </button>
              );
            })}
          </div>

          {isAnswered && item.explanation && (
            <p className="mt-3 rounded-xl bg-muted/60 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
              {item.explanation}
            </p>
          )}

          {isAnswered && (
            <button
              type="button"
              onClick={() => (idx === items.length - 1 ? setFinished(true) : setIdx(idx + 1))}
              className="mt-4 w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.99]"
            >
              {idx === items.length - 1 ? 'See my score' : 'Next question'}
            </button>
          )}
        </motion.div>
      </div>
    </div>
  );
}
