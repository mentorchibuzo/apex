'use client';

import { GraduationCap, MousePointerClick } from 'lucide-react';

// Tappable course catalogue — tap a course and Alex breaks it into a
// step-by-step topic outline (teach flow), no codes to memorize.
export default function CoursesGrid({ block, onSend }) {
  const courses = Array.isArray(block?.courses) ? block.courses : [];
  if (!courses.length) return null;

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-center gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <GraduationCap className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || 'Available courses'}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{courses.length} courses in Apex</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 p-4 sm:p-5">
        {courses.map((c, i) => (
          <button
            key={`${c.code}-${i}`}
            type="button"
            onClick={() => onSend?.(`Teach ${c.code}`)}
            className="min-w-0 rounded-xl border px-3.5 py-3 text-left transition-all hover:border-primary/50 hover:bg-primary/5 active:scale-[0.98]"
          >
            <span className="block truncate text-sm font-extrabold">{c.code}</span>
            {!!c.title && <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{c.title}</span>}
          </button>
        ))}
      </div>

      <p className="flex items-center gap-1.5 border-t px-4 py-3 text-[11px] text-muted-foreground sm:px-5">
        <MousePointerClick className="size-3.5 shrink-0 text-primary" />
        Tap a course to see its topics — then tap a topic to learn it properly.
      </p>
    </div>
  );
}
