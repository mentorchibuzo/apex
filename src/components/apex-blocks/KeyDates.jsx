'use client';

import { motion } from 'motion/react';
import { CalendarDays, Flag, Target, BookOpen, GraduationCap, Sparkles } from 'lucide-react';

const KIND_META = {
  start: { Icon: Flag, tint: 'bg-primary/10 text-primary' },
  checkpoint: { Icon: Target, tint: 'bg-amber-500/15 text-amber-600' },
  revision: { Icon: BookOpen, tint: 'bg-violet-500/10 text-violet-600' },
  exam: { Icon: GraduationCap, tint: 'bg-rose-500/10 text-rose-600' },
  event: { Icon: CalendarDays, tint: 'bg-muted text-muted-foreground' },
};

function relLabel(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return null;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - start.getTime()) / 86400000);
  if (days === 0) return 'Today';
  if (days > 0) return `in ${days}d`;
  return `${-days}d ago`;
}

// Semester key dates: clean calendar list generated on demand. Tap a
// course exam and Alex quizzes you on that course to prepare.
export default function KeyDates({ block, onSend }) {
  const items = Array.isArray(block?.items) ? block.items : [];
  if (!items.length) return null;

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-start gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <CalendarDays className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || 'Key dates'}</p>
          {!!block.summary && <p className="mt-0.5 truncate text-xs text-muted-foreground">{block.summary}</p>}
        </div>
      </div>

      <div className="divide-y divide-border">
        {items.map((it, i) => {
          const meta = KIND_META[it.kind] || KIND_META.event;
          const Icon = meta.Icon;
          const d = it.dateISO ? new Date(it.dateISO) : null;
          const hasRealDate = d && !isNaN(d);
          const rel = hasRealDate ? relLabel(it.dateISO) : null;
          const inner = (
            <>
              <span className={`flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl ${meta.tint}`}>
                {hasRealDate ? (
                  <>
                    <span className="text-base font-extrabold leading-none tabular-nums">{d.getDate()}</span>
                    <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wide">{d.toLocaleDateString(undefined, { month: 'short' })}</span>
                  </>
                ) : (
                  <>
                    <Icon className="size-4" />
                    {!!it.badge && <span className="mt-0.5 max-w-full truncate px-1 text-[9px] font-extrabold uppercase tracking-wide">{it.badge}</span>}
                  </>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{it.label}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {it.when || (hasRealDate ? d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '')}
                  {!!it.courseCode && it.label !== `${it.courseCode} exam` ? ` · ${it.courseCode}` : ''}
                </span>
              </span>
              {!!rel && (
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-extrabold text-primary">{rel}</span>
              )}
            </>
          );
          const rowCls = 'flex w-full items-center gap-3 px-4 py-3 text-left sm:px-5';
          return (
            <motion.div
              key={`${it.label}-${i}`}
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-20px' }}
              transition={{ duration: 0.3, delay: Math.min(i * 0.07, 0.5) }}
            >
              {it.courseCode && onSend ? (
                <button type="button" onClick={() => onSend(`Quiz me on ${it.courseCode}`)} className={`${rowCls} transition-colors hover:bg-muted/60`}>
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
        {block.note || 'Tap a course exam and I’ll quiz you on it to prepare.'}
      </p>
    </div>
  );
}
