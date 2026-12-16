'use client';

import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Lightbulb, Send, RotateCcw, Compass } from 'lucide-react';

// One guided step: the Koji loop in miniature.
// Setup + sketch → ONE question → attempt → hint (never the answer) →
// explanation only after a correct attempt. Then report back to Alex.
function parseNumber(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/);
  if (frac && Number(frac[2]) !== 0) return Number(frac[1]) / Number(frac[2]);
  return null;
}

function Sketch({ visual }) {
  const items = useMemo(() => {
    if (!visual || visual.kind !== 'bars') return [];
    return (visual.items || []).filter(it => it && typeof it.label === 'string' && Number.isFinite(Number(it.value))).slice(0, 6)
      .map(it => ({ label: it.label, value: Number(it.value) }));
  }, [visual]);
  if (!items.length) return null;
  const max = Math.max(...items.map(it => Math.abs(it.value)), 1);
  return (
    <div className="rounded-xl border bg-muted/20 p-3">
      <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i}>
            <div className="mb-0.5 flex items-baseline justify-between text-xs">
              <span className="font-bold">{it.label}</span>
              <span className="font-black tabular-nums text-muted-foreground">{it.value}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full rounded-full bg-primary"
                initial={{ width: 0 }}
                animate={{ width: `${Math.round((Math.abs(it.value) / max) * 100)}%` }}
                transition={{ type: 'spring', stiffness: 90, damping: 20, delay: 0.15 + i * 0.08 }}
              />
            </div>
          </div>
        ))}
      </div>
      {visual.caption ? <p className="mt-2 text-xs text-muted-foreground">{visual.caption}</p> : null}
    </div>
  );
}

export default function GuidedStep({ block, onSend }) {
  const input = block.input || {};
  const isMcq = input.kind !== 'numeric';
  const options = Array.isArray(input.options) ? input.options.slice(0, 5).filter(o => typeof o === 'string') : [];
  const answerIdx = Number.isInteger(input.answer) && input.answer >= 0 && input.answer < Math.max(options.length, 1) ? input.answer : -1;
  const numericAnswer = typeof input.answer === 'number' && Number.isFinite(input.answer) ? input.answer : null;
  const tolerance = Number.isFinite(Number(input.tolerance)) && Number(input.tolerance) >= 0 ? Number(input.tolerance) : 0;

  const [picked, setPicked] = useState(null);
  const [typed, setTyped] = useState('');
  const [tries, setTries] = useState(0);
  const [done, setDone] = useState(false);
  const solvable = isMcq ? (options.length >= 2 && answerIdx >= 0) : numericAnswer !== null;
  if (!block.question || !solvable) return null;

  const checkMcq = (j) => {
    if (done) return;
    setPicked(j);
    if (j === answerIdx) {
      setDone(true);
    } else {
      setTries(t => t + 1);
    }
  };
  const checkNumeric = () => {
    if (done) return;
    const v = parseNumber(typed);
    if (v === null) return;
    if (Math.abs(v - numericAnswer) <= tolerance) {
      setDone(true);
    } else {
      setTries(t => t + 1);
    }
  };
  const showHint = tries >= 1 && block.hint && !done;

  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="border-b px-4 py-3">
        <p className="text-[10px] font-extrabold uppercase tracking-widest text-primary">Guided step{block.title ? ` · ${block.title}` : ''}</p>
      </div>
      <div className="space-y-3 p-4">
        {block.setup ? <p className="text-[13px] leading-relaxed text-muted-foreground">{block.setup}</p> : null}
        <Sketch visual={block.visual} />
        <p className="text-sm font-extrabold leading-snug">{block.question}</p>

        {isMcq ? (
          <div className="space-y-1.5">
            {options.map((opt, j) => {
              const active = picked === j;
              return (
                <motion.button
                  key={j}
                  whileTap={done ? undefined : { scale: 0.97 }}
                  onClick={() => checkMcq(j)}
                  disabled={done}
                  className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px] font-semibold transition-colors disabled:opacity-100 ${done && j === answerIdx
                    ? 'border-green-500 bg-green-500/10'
                    : done && active
                      ? 'border-red-500 bg-red-500/10'
                      : active
                        ? 'border-primary bg-primary/10'
                        : 'hover:border-primary/40'}`}
                >
                  <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-black ${done && j === answerIdx ? 'border-green-500 bg-green-500 text-white' : active ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>
                    {String.fromCharCode(65 + j)}
                  </span>
                  <span className="min-w-0 flex-1">{opt}</span>
                  {done && j === answerIdx && <Check className="size-4 shrink-0 text-green-500" strokeWidth={3} />}
                </motion.button>
              );
            })}
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              value={typed}
              onChange={e => setTyped(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') checkNumeric(); }}
              disabled={done}
              inputMode="decimal"
              placeholder="Your answer…"
              className="h-11 min-w-0 flex-1 rounded-xl border bg-background px-3 font-mono text-sm font-bold outline-none placeholder:font-sans placeholder:font-medium placeholder:text-muted-foreground/60 focus:border-primary disabled:opacity-60"
            />
            <button
              onClick={checkNumeric}
              disabled={done || !typed.trim()}
              className="h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-extrabold text-primary-foreground disabled:opacity-40"
            >
              Check
            </button>
          </div>
        )}

        <AnimatePresence>
          {showHint && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <p className="text-[13px] leading-snug"><span className="font-extrabold text-amber-700 dark:text-amber-400">Hint — not the answer: </span>{block.hint}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {done && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-green-500/40 bg-green-500/10 p-3"
            >
              <p className="flex items-center gap-1.5 text-sm font-black text-green-600 dark:text-green-400">
                <Check className="size-4" strokeWidth={3} /> Got it{tries > 0 ? ` — took ${tries + 1} tries` : ' — first try'}!
              </p>
              {block.explain ? <p className="mt-1 text-[13px] leading-relaxed">{block.explain}</p> : null}
              <div className="mt-2.5 flex gap-2">
                {onSend && (
                  <button
                    onClick={() => onSend(`I just solved "${block.title || 'the guided step'}"${tries > 0 ? ` after ${tries + 1} tries` : ' on the first try'}. What's next?`)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-green-600 py-2 text-xs font-extrabold text-white"
                  >
                    <Send className="size-3.5" /> Tell Alex — next step
                  </button>
                )}
                <button
                  onClick={() => { setPicked(null); setTyped(''); setTries(0); setDone(false); }}
                  aria-label="Retry step"
                  className="flex items-center justify-center rounded-xl border px-3 text-muted-foreground hover:bg-muted"
                >
                  <RotateCcw className="size-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!done && tries === 0 && (
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Compass className="size-3.5" /> Try it yourself first — hints appear if you miss.
          </p>
        )}
      </div>
    </div>
  );
}
