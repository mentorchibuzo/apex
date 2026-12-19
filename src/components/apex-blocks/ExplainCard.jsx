'use client';

import { Lightbulb, Timer, Layers, BookOpen, Check, Database } from 'lucide-react';

// Grounded explanation as a proper app card — not a wall of chat text.
// Body + key points from the bank, with one-tap follow-ups (quiz,
// flashcards, full course outline) right inside the card.
export default function ExplainCard({ block, onSend }) {
  if (!block?.title) return null;
  const points = Array.isArray(block.points) ? block.points : [];
  const code = block.courseCode || '';
  const topicForCards = String(block.title).replace(/"/g, '');

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-start gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <Lightbulb className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug">{block.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <Database className="size-3" />
            {block.source === 'reading' ? 'From your course reading' : 'From the Apex bank'}
            {code && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 font-extrabold text-primary">{code}</span>
            )}
          </p>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {!!block.body && (
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{block.body}</p>
        )}
        {points.length > 0 && (
          <div className="mt-4">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">Key points</p>
            <ul className="mt-2 space-y-1.5">
              {points.map((p, i) => (
                <li key={i} className="flex items-start gap-2 text-sm leading-relaxed">
                  <Check className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t px-4 py-3 sm:px-5">
        {code && (
          <button
            type="button"
            onClick={() => onSend?.(`Quiz me on ${code}`)}
            className="flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-95"
          >
            <Timer className="size-3.5" /> Quiz me on {code}
          </button>
        )}
        <button
          type="button"
          onClick={() => onSend?.(code ? `Flashcards on ${topicForCards} in ${code}` : `Flashcards on ${topicForCards}`)}
          className="flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all hover:bg-muted active:scale-95"
        >
          <Layers className="size-3.5" /> Flashcards
        </button>
        {code && (
          <button
            type="button"
            onClick={() => onSend?.(`Teach ${code}`)}
            className="flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all hover:bg-muted active:scale-95"
          >
            <BookOpen className="size-3.5" /> Full {code} outline
          </button>
        )}
      </div>
    </div>
  );
}
