'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { Layers, Shuffle, ChevronLeft, ChevronRight, Check, RotateCcw } from 'lucide-react';

// On-demand flashcard deck generated from the bank. Tap to flip, grade
// yourself honestly — "Got it" only counts if you said the answer out
// loud before flipping.
export default function Flashcards({ block }) {
  const initial = Array.isArray(block?.cards) ? block.cards : [];
  const [cards, setCards] = useState(initial);
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [grades, setGrades] = useState({}); // index -> 'known' | 'learning'

  if (!cards.length) return null;
  const card = cards[pos];
  const knownCount = Object.values(grades).filter(g => g === 'known').length;
  const pct = Math.round((knownCount / cards.length) * 100);

  const go = (next) => { setPos(Math.max(0, Math.min(cards.length - 1, next))); setFlipped(false); };
  const grade = (g) => {
    setGrades(prev => ({ ...prev, [pos]: g }));
    if (pos < cards.length - 1) go(pos + 1); else setFlipped(false);
  };
  const shuffle = () => {
    setCards(prev => [...prev].sort(() => Math.random() - 0.5));
    setGrades({});
    setPos(0);
    setFlipped(false);
  };

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-center gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Layers className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || 'Flashcards'}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Card {pos + 1} of {cards.length} · {knownCount} mastered
          </p>
        </div>
        <button
          type="button"
          onClick={shuffle}
          aria-label="Shuffle deck"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Shuffle className="size-4" />
        </button>
      </div>

      <div className="h-1.5 bg-muted">
        <motion.div
          className="h-full bg-emerald-500"
          initial={{ width: '0%' }}
          animate={{ width: `${pct}%` }}
          transition={{ type: 'spring', stiffness: 120, damping: 22 }}
        />
      </div>

      <div className="p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setFlipped(f => !f)}
          className="flex min-h-[170px] w-full flex-col items-center justify-center gap-3 rounded-2xl border bg-muted/40 p-6 text-center transition-colors hover:bg-muted/60"
        >
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-muted-foreground">
            {flipped ? 'Answer' : 'Question'}
          </span>
          <motion.span
            key={`${pos}-${flipped}`}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18 }}
            className={flipped ? 'text-sm leading-relaxed' : 'text-base font-bold leading-snug sm:text-lg'}
          >
            {flipped ? card.back : card.front}
          </motion.span>
          <span className="text-[11px] text-muted-foreground">{flipped ? 'Tap to flip back' : 'Tap to reveal the answer'}</span>
        </button>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => go(pos - 1)}
            disabled={pos === 0}
            className="flex size-9 items-center justify-center rounded-xl border transition-all hover:bg-muted disabled:opacity-40"
            aria-label="Previous card"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => grade('learning')}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-extrabold text-amber-700 transition-all hover:bg-amber-500/20 dark:text-amber-400"
          >
            <RotateCcw className="size-3.5" /> Still learning
          </button>
          <button
            type="button"
            onClick={() => grade('known')}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-white transition-all hover:bg-emerald-600"
          >
            <Check className="size-3.5" /> Got it
          </button>
          <button
            type="button"
            onClick={() => go(pos + 1)}
            disabled={pos === cards.length - 1}
            className="flex size-9 items-center justify-center rounded-xl border transition-all hover:bg-muted disabled:opacity-40"
            aria-label="Next card"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap justify-center gap-1">
          {cards.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => go(i)}
              aria-label={`Go to card ${i + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                grades[i] === 'known' ? 'w-4 bg-emerald-500' : grades[i] === 'learning' ? 'w-4 bg-amber-400' : i === pos ? 'w-4 bg-primary' : 'w-2 bg-muted-foreground/30'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
