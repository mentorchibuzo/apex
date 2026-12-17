'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Map, Flag, Sparkles, Loader2, CheckCircle2 } from 'lucide-react';

// On-demand generated semester roadmap: weeks of real curriculum topics,
// paced evenly, with checkpoint weeks. It builds procedurally — weeks
// reveal one by one like it's being generated live (whatever the source),
// gently following the chat scroll only if the reader is pinned to the
// bottom. Tap any topic -> Alex teaches it.
export default function Roadmap({ block, onSend }) {
  const weeks = Array.isArray(block?.weeks) ? block.weeks : [];
  const courses = Array.isArray(block?.courses) ? block.courses : [];
  const [shown, setShown] = useState(0);
  const rootRef = useRef(null);
  const pinnedRef = useRef(null);

  // Procedural reveal: weeks appear in sequence; the chat scroll follows
  // only while the reader is pinned to the bottom, so reading history is
  // never interrupted by generation.
  useEffect(() => {
    if (!weeks.length) return;
    // Find the chat's scroll container and whether we're pinned to its bottom.
    let scroller = null;
    let node = rootRef.current;
    while (node && node !== document.body) {
      const oy = getComputedStyle(node).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) { scroller = node; break; }
      node = node.parentElement;
    }
    if (scroller) {
      pinnedRef.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 140 ? scroller : null;
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setShown(weeks.length);
      return;
    }
    const id = setInterval(() => {
      setShown(s => {
        if (s >= weeks.length) { clearInterval(id); return s; }
        return s + 1;
      });
    }, 190);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const scroller = pinnedRef.current;
    if (scroller && shown > 0 && shown < weeks.length) {
      requestAnimationFrame(() => { scroller.scrollTop = scroller.scrollHeight; });
    }
  }, [shown, weeks.length]);

  if (!weeks.length) return null;

  const generating = shown < weeks.length;
  const shownFor = (w) => Math.min((w.items || []).length, 5);

  return (
    <div ref={rootRef} className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-start gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Map className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || 'Semester roadmap'}</p>
          {!!block.summary && <p className="mt-0.5 truncate text-xs text-muted-foreground">{block.summary}</p>}
        </div>
      </div>

      <div className="border-b px-4 pb-3 pt-3 sm:px-5">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="h-full rounded-full bg-primary"
            initial={{ width: '0%' }}
            animate={{ width: `${Math.round((shown / weeks.length) * 100)}%` }}
            transition={{ type: 'spring', stiffness: 120, damping: 22 }}
          />
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
          {generating
            ? <><Loader2 className="size-3 animate-spin text-primary" /> Generating roadmap… week {Math.min(shown + 1, weeks.length)} of {weeks.length}</>
            : <><CheckCircle2 className="size-3 text-emerald-500" /> Roadmap ready — {weeks.length} weeks</>}
        </p>
      </div>

      {!!courses.length && (
        <motion.div
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }}
          className="flex flex-wrap gap-1.5 border-b px-4 py-3 sm:px-5">
          {courses.map((c, i) => (
            <span key={`${c.code}-${i}`} className="flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold">
              <span className="size-2 shrink-0 rounded-full" style={{ background: c.color || 'var(--primary)' }} />
              {c.code}
              {!!c.title && <span className="max-w-[130px] truncate font-medium text-muted-foreground">{c.title}</span>}
            </span>
          ))}
        </motion.div>
      )}

      <div className="px-4 py-3 sm:px-5">
        {weeks.slice(0, shown).map((w, wi) => (
          <motion.div
            key={`week-${w.week ?? wi}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 160, damping: 22 }}
            className="flex gap-3"
          >
            <div className="flex flex-col items-center">
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${w.milestone ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
                {w.milestone ? <Flag className="size-3.5" /> : (w.week ?? wi + 1)}
              </span>
              {wi < weeks.length - 1 && <span className="w-px flex-1 bg-border" />}
            </div>
            <div className="min-w-0 flex-1 pb-4">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-1">
                <span className="text-[13px] font-bold">{w.label || `Week ${w.week ?? wi + 1}`}</span>
                {!!w.phase && <span className="text-[11px] text-muted-foreground">{w.phase}</span>}
                {!!w.milestone && (
                  <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-primary">Checkpoint</span>
                )}
              </p>
              <div className="mt-1.5 space-y-0.5">
                {(w.items || []).slice(0, 5).map((it, ii) => (
                  <button
                    key={ii}
                    type="button"
                    onClick={() => onSend?.(`Teach me "${it.topic}" in ${it.course}`)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/70"
                  >
                    <span className="size-1.5 shrink-0 rounded-full" style={{ background: it.color || 'var(--primary)' }} />
                    <span className="w-[68px] shrink-0 truncate text-[11px] font-extrabold">{it.course}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px]">{it.topic}</span>
                  </button>
                ))}
                {(w.items || []).length > shownFor(w) && (
                  <p className="px-2 pt-0.5 text-[11px] text-muted-foreground">+{(w.items || []).length - shownFor(w)} more topics this week</p>
                )}
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <p className="flex items-center gap-1.5 border-t px-4 py-3 text-[11px] text-muted-foreground sm:px-5">
        <Sparkles className="size-3.5 shrink-0 text-primary" />
        {generating ? 'Building your plan week by week…' : 'Generated from your curriculum topics — tap any topic and I’ll teach it.'}
      </p>
    </div>
  );
}
