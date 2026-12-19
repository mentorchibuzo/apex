'use client';

import { motion } from 'motion/react';
import { BookOpen, Check, Sparkles, MousePointerClick } from 'lucide-react';

// Structured lesson outline for one course: every topic (with subtopics)
// in study order. Done topics are ticked, the recommended next one is
// flagged — tap any topic and Alex teaches it deep, then this outline
// comes back with progress updated.
export default function LessonOutline({ block, onSend }) {
  const topics = Array.isArray(block?.topics) ? block.topics : [];
  if (!topics.length) return null;

  const doneCount = topics.filter(t => t.state === 'done').length;
  const pct = Math.round((doneCount / topics.length) * 100);
  const teach = (title) => onSend?.(`Teach me "${String(title).replace(/"/g, '')}" in ${block.courseCode}`);

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-start gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <BookOpen className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || `${block.courseCode} outline`}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {block.courseTitle || block.courseCode} · {topics.length} topics
          </p>
        </div>
        {doneCount > 0 && (
          <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
            {doneCount}/{topics.length} done
          </span>
        )}
      </div>

      <div className="border-b px-4 pb-3 pt-3 sm:px-5">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="h-full rounded-full bg-primary"
            initial={{ width: '0%' }}
            animate={{ width: `${pct}%` }}
            transition={{ type: 'spring', stiffness: 120, damping: 22 }}
          />
        </div>
        <p className="mt-1.5 text-[11px] font-semibold text-muted-foreground">
          {doneCount === topics.length
            ? 'Outline complete — tap any topic to revisit it.'
            : doneCount > 0
              ? `${pct}% through — keep going, one topic at a time.`
              : 'Tap any topic to start — I recommend the highlighted one first.'}
        </p>
      </div>

      <div className="px-4 py-3 sm:px-5">
        {topics.map((t, i) => {
          const isDone = t.state === 'done';
          const isNext = t.state === 'next';
          return (
            <motion.div
              key={`${t.title}-${i}`}
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-20px' }}
              transition={{ duration: 0.25, delay: Math.min(i * 0.03, 0.3) }}
              className="flex gap-3"
            >
              <div className="flex flex-col items-center">
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                  isDone
                    ? 'bg-emerald-500 text-white'
                    : isNext
                      ? 'bg-primary text-primary-foreground ring-4 ring-primary/20'
                      : 'bg-muted text-foreground'
                }`}>
                  {isDone ? <Check className="size-4" /> : i + 1}
                </span>
                {i < topics.length - 1 && <span className="w-px flex-1 bg-border" />}
              </div>
              <div className="min-w-0 flex-1 pb-3.5">
                <button
                  type="button"
                  onClick={() => teach(t.title)}
                  className={`w-full rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted/70 active:scale-[0.99] ${isNext ? 'bg-primary/5' : ''}`}
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={`text-[13px] font-bold ${isDone ? 'text-muted-foreground' : ''}`}>{t.title}</span>
                    {isNext && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-primary">
                        <Sparkles className="size-3" /> Recommended next
                      </span>
                    )}
                    {isDone && (
                      <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                        Done
                      </span>
                    )}
                  </span>
                  {Array.isArray(t.subtopics) && t.subtopics.length > 0 && (
                    <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">
                      {t.subtopics.join('  ·  ')}
                    </span>
                  )}
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>

      <p className="flex items-center gap-1.5 border-t px-4 py-3 text-[11px] text-muted-foreground sm:px-5">
        <MousePointerClick className="size-3.5 shrink-0 text-primary" />
        Tap a topic to go deep — I’ll teach it, tick it off, and point you to what’s next.
      </p>
    </div>
  );
}
