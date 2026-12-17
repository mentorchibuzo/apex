'use client';

import { motion } from 'motion/react';
import { Target, Sparkles, ListChecks, NotebookPen } from 'lucide-react';

function confColor(c) {
  if (c >= 70) return 'bg-emerald-500';
  if (c >= 50) return 'bg-amber-500';
  return 'bg-sky-500';
}

// Dedicated predictor output: likely exam questions with the evidence
// behind each one (topic frequency in the bank). Confidence is computed
// server-side from topic heat — tap a row to drill that topic for real.
export default function Predictions({ block, onSend }) {
  const items = Array.isArray(block?.items) ? block.items : [];
  if (!items.length) return null;
  const generated = block.mode !== 'bank';
  const totalQ = block.analysis?.totalQuestions;
  const topicsN = block.analysis?.topicsAnalyzed;

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-start gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Target className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || 'Likely exam questions'}</p>
          {!!block.summary && <p className="mt-0.5 truncate text-xs text-muted-foreground">{block.summary}</p>}
        </div>
        <span className={'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ' + (generated ? 'bg-violet-500/10 text-violet-600' : 'bg-sky-500/10 text-sky-600')}>
          {generated ? 'Generated' : 'Bank matches'}
        </span>
      </div>

      {(Number.isFinite(totalQ) || Number.isFinite(topicsN)) && (
        <p className="border-b px-4 py-2.5 text-[11px] font-semibold text-muted-foreground sm:px-5">
          {Number.isFinite(totalQ) && <><span className="font-extrabold tabular-nums text-foreground">{totalQ}</span> past questions analyzed</>}
          {Number.isFinite(totalQ) && Number.isFinite(topicsN) && <span className="mx-1.5 text-border">|</span>}
          {Number.isFinite(topicsN) && <><span className="font-extrabold tabular-nums text-foreground">{topicsN}</span> topics mapped</>}
        </p>
      )}

      <div className="divide-y divide-border">
        {items.map((it, i) => {
          const FormatIcon = it.format === 'mcq' ? ListChecks : NotebookPen;
          const inner = (
            <>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-extrabold tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium leading-snug">{it.question}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold">
                    <span className="size-1.5 rounded-full" style={{ background: it.color || 'var(--primary)' }} />
                    {it.topic}
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold text-muted-foreground">
                    <FormatIcon className="size-3" /> {it.format === 'mcq' ? 'MCQ' : 'Theory'}
                  </span>
                  {!!it.marks && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold text-muted-foreground">{it.marks}</span>
                  )}
                </span>
                {!!it.basis && <span className="mt-1 block truncate text-[11px] text-muted-foreground">{it.basis}</span>}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                  <motion.span
                    className={`block h-full rounded-full ${confColor(it.confidence || 0)}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(0, Math.min(100, it.confidence || 0))}%` }}
                    transition={{ type: 'spring', stiffness: 90, damping: 20, delay: 0.15 + i * 0.06 }}
                  />
                </span>
                <span className="text-[10px] font-extrabold tabular-nums text-muted-foreground">{it.confidence ?? 0}% likely</span>
              </span>
            </>
          );
          const rowCls = 'flex w-full items-start gap-3 px-4 py-3 text-left sm:px-5';
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-20px' }}
              transition={{ duration: 0.3, delay: Math.min(i * 0.06, 0.45) }}
            >
              {onSend ? (
                <button
                  type="button"
                  onClick={() => onSend(block.courseCode ? `Quiz me on ${it.topic} in ${block.courseCode}` : `Quiz me on ${it.topic}`)}
                  className={`${rowCls} transition-colors hover:bg-muted/60`}
                >
                  {inner}
                </button>
              ) : (
                <div className={rowCls}>{inner}</div>
              )}
            </motion.div>
          );
        })}
      </div>

      <p className="flex items-center gap-1.5 border-t px-4 py-3 text-[11px] text-muted-foreground sm:px-5">
        <Sparkles className="size-3.5 shrink-0 text-primary" />
        {generated
          ? 'Predicted from past-paper patterns in the bank — estimates, not guarantees. Tap any row to drill that topic with real questions.'
          : 'Closest real past questions from the hottest topics — practice these first. Tap any row to drill that topic.'}
      </p>
    </div>
  );
}
