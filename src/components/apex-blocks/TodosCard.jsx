'use client';

import { useState } from 'react';
import { ListTodo, Check, Trash2 } from 'lucide-react';
import { getToken } from '@/lib/auth';

// Interactive todo checklist inside the chat — tick items off or delete
// them right here (synced to /api/todos), no separate panel needed.
export default function TodosCard({ block }) {
  const [items, setItems] = useState(() => (Array.isArray(block?.items) ? block.items : []));
  if (!Array.isArray(block?.items) && !items.length) return null;

  const open = items.filter(t => !t.done).length;

  const act = async (action, id) => {
    try {
      await fetch('/api/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ action, id }),
      });
    } catch {}
  };

  const toggle = (id) => {
    setItems(prev => prev.map(t => (t.id === id ? { ...t, done: !t.done } : t)));
    act('toggle', id);
  };
  const remove = (id) => {
    setItems(prev => prev.filter(t => t.id !== id));
    act('delete', id);
  };

  return (
    <div className="overflow-hidden rounded-2xl border bg-card text-left">
      <div className="flex items-center gap-3 border-b p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ListTodo className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{block.title || 'My todos'}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {open === 0 ? 'All clear 🎉' : `${open} open item${open === 1 ? '' : 's'}`}
          </p>
        </div>
      </div>

      <div className="p-3 sm:p-4">
        {items.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">Everything done. Tell me what&apos;s next!</p>
        ) : (
          <ul className="space-y-1.5">
            {items.map(t => (
              <li key={t.id} className="group flex items-center gap-2.5 rounded-xl border px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => toggle(t.id)}
                  aria-label={t.done ? 'Mark as not done' : 'Mark as done'}
                  className={`flex size-6 shrink-0 items-center justify-center rounded-md border transition-all ${
                    t.done ? 'border-emerald-500 bg-emerald-500 text-white' : 'hover:border-emerald-500 hover:bg-emerald-500/10'
                  }`}
                >
                  {t.done && <Check className="size-4" />}
                </button>
                <span className={`min-w-0 flex-1 truncate text-sm ${t.done ? 'text-muted-foreground line-through' : ''}`}>
                  {t.text}
                </span>
                <button
                  type="button"
                  onClick={() => remove(t.id)}
                  aria-label="Delete todo"
                  className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
