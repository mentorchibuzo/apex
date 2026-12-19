'use client';

import { useState, useEffect, useRef, Fragment } from 'react';
import { Send, ArrowLeft, Check, Plus, Trash2, Timer, ListTodo, Lightbulb, Orbit, SquarePen, PanelLeft, Search, Pencil, X, Layers, ListChecks } from 'lucide-react';
import Link from 'next/link';
import { getUser, getToken } from '@/lib/auth';
import { toast } from 'sonner';
import QuizModal from '@/components/QuizModal';
import FormattedContent from '@/components/FormattedContent';
import ApexBlocks from './apex-blocks/ApexBlocks';

const WELCOME = `Hey there! 👋 I'm **Alex**, your study tutor. I can help you practice with past questions, explain concepts, quiz you with a timer, and manage your todo list.\n\nTry:\n• *"Quiz me on PHY 102"*\n• *"Explain citizenship"*\n• *"Create my semester roadmap"*\n• *"Add review notes to my todo"*`;

// Alex replies often use single-newline bullets (•) and quiz options
// (**A.** …) that plain markdown would collapse into one paragraph.
// Normalize: • → list items, blank line before headings/first bullet/
// each option, so FormattedContent renders real lists and spacing.
function formatChatMarkdown(text) {
  if (!text) return text;
  const isOption = (l) => /^\s*(?:\*\*)?[A-Da-d][.)](?:\*\*)?\s/.test(l);
  const isBullet = (l) => /^\s*[•·]\s+/.test(l);
  const isHeading = (l) => /^\s{0,3}#{1,6}\s/.test(l);
  const out = [];
  for (const rawLine of String(text).split('\n')) {
    const line = isBullet(rawLine) ? rawLine.replace(/^(\s*)[•·]\s+/, '$1- ') : rawLine;
    const prev = out[out.length - 1];
    const prevNonEmpty = prev !== undefined && prev.trim() !== '';
    const prevIsBullet = prev !== undefined && /^\s*[-*+]\s+/.test(prev);
    if (prevNonEmpty && (isOption(line) || isHeading(line) || (isBullet(line) && !prevIsBullet))) {
      out.push('');
    }
    out.push(line);
  }
  return out.join('\n');
}

function newSessionId() {
  try { return crypto.randomUUID() } catch { return `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` }
}
function storedSessionId() {
  try { return localStorage.getItem('alex_session') || null } catch { return null }
}
function storeSessionId(id) {
  try { localStorage.setItem('alex_session', id) } catch {}
}

// ChatGPT-style history list buckets (by last activity).
function groupSessionsByDate(sessions) {
  const DAY = 86400000;
  const sod = new Date(); sod.setHours(0, 0, 0, 0);
  const today = sod.getTime();
  const t = (s) => { const v = s.updatedAt ? new Date(s.updatedAt).getTime() : NaN; return Number.isFinite(v) ? v : 0; };
  const buckets = [
    ['Today', (s) => t(s) >= today],
    ['Yesterday', (s) => t(s) >= today - DAY && t(s) < today],
    ['Previous 7 days', (s) => t(s) >= today - 6 * DAY && t(s) < today - DAY],
    ['Previous 30 days', (s) => t(s) >= today - 29 * DAY && t(s) < today - 6 * DAY],
    ['Older', (s) => t(s) < today - 29 * DAY],
  ];
  return buckets
    .map(([label, test]) => ({ label, items: sessions.filter(test) }))
    .filter(b => b.items.length > 0);
}

function SidebarContent({ sessions, currentId, loading, user, onSwitch, onDelete, onRename, onNew, onClose }) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [confirmId, setConfirmId] = useState(null);

  const q = query.trim().toLowerCase();
  const visible = q ? sessions.filter(s => (s.title || '').toLowerCase().includes(q)) : sessions;
  const groups = groupSessionsByDate(visible);

  const startRename = (s) => { setEditingId(s.id); setEditDraft(s.title || ''); setConfirmId(null); };
  const commitRename = (id) => {
    const title = editDraft.replace(/\s+/g, ' ').trim();
    setEditingId(null);
    if (title) onRename(id, title);
  };

  const initial = (user?.name || user?.email || 'A').trim().charAt(0).toUpperCase();

  return (
    <div className="flex h-full flex-col">
      {/* Brand + close row */}
      <div className="flex items-center gap-2 px-3 pt-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Orbit className="size-4" />
        </div>
        <span className="min-w-0 flex-1 truncate text-sm font-bold">Alex</span>
        <button onClick={onClose} className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" aria-label="Close sidebar">
          <PanelLeft className="size-4" />
        </button>
      </div>

      <div className="px-3 pt-3">
        <button
          onClick={onNew}
          className="flex w-full items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-sm font-extrabold text-primary-foreground transition hover:opacity-90 active:scale-[0.98]"
        >
          <SquarePen className="size-4" /> New chat
        </button>
        {user?.email && (
          <div className="mt-2 flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 focus-within:ring-1 focus-within:ring-primary/30">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats"
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
            />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Clear search" className="shrink-0 text-muted-foreground hover:text-foreground">
                <X className="size-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Chat list */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {!user?.email ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm font-semibold">Sign in to keep your chats</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Your conversations save to your account so you can pick up right where you left off.</p>
            <Link href="/auth" onClick={onClose} className="mt-4 inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground transition hover:opacity-90">
              Sign in
            </Link>
          </div>
        ) : loading && sessions.length === 0 ? (
          <div className="space-y-1.5 px-1 pt-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 animate-pulse rounded-lg bg-muted/70" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">
            {q ? `No chats match “${query.trim()}”.` : 'No chats yet — say hello to Alex!'}
          </p>
        ) : (
          groups.map(g => (
            <div key={g.label}>
              <p className="px-3 pb-1 pt-4 text-[11px] font-semibold text-muted-foreground">{g.label}</p>
              <div className="space-y-0.5">
                {g.items.map(s => {
                  const isCurrent = s.id === currentId;
                  const isEditing = editingId === s.id;
                  const isConfirming = confirmId === s.id;
                  return (
                    <div
                      key={s.id}
                      className={`group relative flex items-center gap-1 rounded-lg px-3 py-2 transition-colors ${isCurrent ? 'bg-accent' : 'hover:bg-accent/60'}`}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(s.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          onBlur={() => commitRename(s.id)}
                          maxLength={80}
                          className="min-w-0 flex-1 rounded-md border border-primary/40 bg-background px-1.5 py-0.5 text-sm outline-none"
                        />
                      ) : isConfirming ? (
                        <>
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-red-500">Delete this chat?</span>
                          <button
                            onClick={() => { setConfirmId(null); onDelete(s.id); }}
                            className="shrink-0 rounded-md bg-red-500 px-2 py-1 text-[11px] font-bold text-white transition hover:bg-red-600"
                          >
                            Delete
                          </button>
                          <button
                            onClick={() => setConfirmId(null)}
                            className="shrink-0 rounded-md px-2 py-1 text-[11px] font-bold text-muted-foreground transition hover:bg-background"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => onSwitch(s.id)} className="min-w-0 flex-1 truncate text-left text-sm" title={s.title}>
                            {s.title}
                          </button>
                          {s.id !== 'legacy' && (
                            <span className={`shrink-0 items-center gap-0.5 ${isCurrent ? 'flex' : 'hidden group-hover:flex'}`}>
                              <button onClick={() => startRename(s)} aria-label="Rename chat" className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground">
                                <Pencil className="size-3" />
                              </button>
                              <button onClick={() => setConfirmId(s.id)} aria-label="Delete chat" className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500">
                                <Trash2 className="size-3" />
                              </button>
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Account chip */}
      {user?.email && (
        <div className="flex items-center gap-2.5 border-t px-4 py-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-extrabold text-primary-foreground">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold">{user.name || 'Student'}</div>
            <div className="truncate text-[11px] text-muted-foreground">{user.email}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function TodoItem({ todo, onToggle, onDelete }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
      <button
        onClick={() => onToggle(todo._id)}
        className={`flex size-5 shrink-0 items-center justify-center rounded border transition-colors ${
          todo.done ? 'bg-green-500 border-green-500 text-white' : 'hover:bg-accent'
        }`}
      >
        {todo.done && <Check className="size-3" />}
      </button>
      <span className={`flex-1 min-w-0 truncate ${todo.done ? 'line-through text-muted-foreground' : ''}`}>
        {todo.text}
      </span>
      <button onClick={() => onDelete(todo._id)} className="text-muted-foreground hover:text-red-500 transition-colors shrink-0">
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

function TodoPanel({ todos, setTodos, onClose }) {
  const [newText, setNewText] = useState('');

  const addTodo = async () => {
    if (!newText.trim()) return;
    const token = getToken();
    const res = await fetch('/api/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'add', text: newText.trim() }),
    });
    const data = await res.json();
    if (data.todo) setTodos(prev => [data.todo, ...prev]);
    setNewText('');
  };

  const toggleTodo = async (id) => {
    const token = getToken();
    const res = await fetch('/api/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'toggle', id }),
    });
    const data = await res.json();
    if (data.success) setTodos(prev => prev.map(t => t._id === id ? { ...t, done: data.done } : t));
  };

  const deleteTodo = async (id) => {
    const token = getToken();
    await fetch('/api/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'delete', id }),
    });
    setTodos(prev => prev.filter(t => t._id !== id));
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-5 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="relative w-full max-w-md rounded-2xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <span className="text-sm font-bold">📋 My Todos</span>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="size-4" />
          </button>
        </div>
        <div className="space-y-2 px-5 py-4 max-h-80 overflow-y-auto">
          {todos.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">No todos yet. Ask Alex to add some!</p>}
          {todos.map(t => <TodoItem key={t._id} todo={t} onToggle={toggleTodo} onDelete={deleteTodo} />)}
        </div>
        <div className="border-t px-5 py-3">
          <div className="flex gap-2">
            <input
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addTodo() }}
              placeholder="Add a todo..."
              className="flex-1 rounded-xl border bg-muted/50 px-3.5 py-2 text-sm outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
            />
            <button onClick={addTodo} disabled={!newText.trim()} className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-40">
              <Plus className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatPanel({ messages, loading, historyLoading, input, setInput, send, listRef, inputRef, actionsBar }) {
  return (
    <>
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4 lg:px-10 lg:py-6">
        {historyLoading && messages.length === 0 && (
          <div className="space-y-3" aria-label="Loading conversation">
            <div className="flex justify-end"><div className="h-10 w-48 animate-pulse rounded-2xl bg-muted/70" /></div>
            <div className="flex justify-start"><div className="h-16 w-72 max-w-[85%] animate-pulse rounded-2xl bg-muted/70" /></div>
            <div className="flex justify-end"><div className="h-10 w-36 animate-pulse rounded-2xl bg-muted/70" /></div>
            <div className="flex justify-start"><div className="h-12 w-80 max-w-[85%] animate-pulse rounded-2xl bg-muted/70" /></div>
          </div>
        )}
        {messages.map((m, i) => (
          <Fragment key={i}>
          <div className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed lg:max-w-[75%] lg:px-5 lg:py-3 lg:text-[15px] ${
              m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted/70 text-foreground'
            }`}>
              {m.role === 'user' ? (
                <div className="whitespace-pre-wrap">{m.text}</div>
              ) : (
                <div className="chat-md">
                  <FormattedContent content={formatChatMarkdown(m.text)} />
                </div>
              )}
            </div>
          </div>
          {m.role !== 'user' && Array.isArray(m.blocks) && m.blocks.length > 0 && (
            <div className="mt-2 lg:max-w-[75%]">
              <ApexBlocks blocks={m.blocks} onSend={send} />
            </div>
          )}
          </Fragment>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl bg-muted/70 px-4 py-3 lg:max-w-[75%]">
              <div className="flex items-center gap-1.5">
                <div className="size-2 animate-bounce rounded-full bg-muted-foreground/40" style={{ animationDelay: '0ms' }} />
                <div className="size-2 animate-bounce rounded-full bg-muted-foreground/40" style={{ animationDelay: '150ms' }} />
                <div className="size-2 animate-bounce rounded-full bg-muted-foreground/40" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
      </div>

      {actionsBar}

      <div className="flex shrink-0 items-center gap-2 border-t p-3 lg:px-10 lg:py-4">
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
          placeholder="Ask Alex anything..."
          className="flex-1 rounded-xl border bg-muted/50 px-4 py-2.5 text-sm outline-none placeholder:text-muted-foreground/60 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 lg:py-3 lg:text-[15px]"
          disabled={loading}
        />
        <button
          onClick={() => send()}
          disabled={!input.trim() || loading}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-40"
        >
          <Send className="size-4" />
        </button>
      </div>
    </>
  );
}

export default function AlexChat({ fullPage }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const [todos, setTodos] = useState([]);
  const [showTodos, setShowTodos] = useState(false);
  const [user, setUser] = useState(null);
  const [mounted, setMounted] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [sessionId, setSessionId] = useState(() => storedSessionId() || newSessionId());
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try { return localStorage.getItem('alex_sidebar') !== 'closed'; } catch { return true; }
  });
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  // Instant switching: conversations already opened this visit are kept
  // in memory, so clicking back in the sidebar never refetches.
  const msgCache = useRef(new Map());
  const messagesRef = useRef([]);
  const currentSessionRef = useRef(sessionId);
  const loadedForRef = useRef(null);
  const refreshTimer = useRef(null);

  const refreshSessions = async () => {
    try {
      const r = await fetch('/api/chat?sessions=1', { headers: { Authorization: `Bearer ${getToken()}` } });
      const d = await r.json().catch(() => ({}));
      if (Array.isArray(d.sessions)) setSessions(d.sessions);
    } catch {}
    setSessionsLoading(false);
  };

  const loadSessionMessages = async (sid) => {
    const cached = msgCache.current.get(sid);
    if (cached) {
      loadedForRef.current = sid;
      setMessages(cached);
      setHistoryLoaded(true);
      return;
    }
    try {
      const r = await fetch(`/api/chat?sessionId=${encodeURIComponent(sid)}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await r.json().catch(() => ({}));
      const msgs = data.messages?.length > 0
        ? data.messages
        : (fullPage ? [{ role: 'assistant', text: WELCOME }] : []);
      msgCache.current.set(sid, msgs);
      // Only paint if the student is still on this chat.
      if (currentSessionRef.current === sid) {
        loadedForRef.current = sid;
        setMessages(msgs);
      }
    } catch {
      if (currentSessionRef.current === sid) {
        loadedForRef.current = sid;
        if (fullPage) setMessages([{ role: 'assistant', text: WELCOME }]);
      }
    }
    if (currentSessionRef.current === sid) setHistoryLoaded(true);
  };

  const startNewChat = () => {
    const id = newSessionId();
    currentSessionRef.current = id;
    loadedForRef.current = id;
    setSessionId(id);
    storeSessionId(id);
    const welcome = [{ role: 'assistant', text: WELCOME }];
    msgCache.current.set(id, welcome);
    setMessages(welcome);
    setHistoryLoaded(true);
    setMobileSidebar(false);
    try { inputRef.current?.focus() } catch {}
  };

  const switchSession = async (id) => {
    if (id === currentSessionRef.current) { setMobileSidebar(false); return; }
    currentSessionRef.current = id;
    setSessionId(id);
    storeSessionId(id);
    setMobileSidebar(false);
    const cached = msgCache.current.get(id);
    if (cached) {
      loadedForRef.current = id;
      setMessages(cached);
      setHistoryLoaded(true);
      return;
    }
    setMessages([]);
    setHistoryLoaded(false);
    await loadSessionMessages(id);
  };

  const deleteSession = async (id) => {
    msgCache.current.delete(id);
    setSessions(prev => prev.filter(s => s.id !== id));
    try {
      await fetch(`/api/chat?sessionId=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
      });
    } catch {}
    if (id === currentSessionRef.current) startNewChat();
  };

  const renameSession = async (id, title) => {
    setSessions(prev => prev.map(s => (s.id === id ? { ...s, title, customTitle: true } : s)));
    try {
      await fetch('/api/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ sessionId: id, title }),
      });
    } catch {}
  };

  const toggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSidebar(v => !v);
    } else {
      setSidebarOpen(v => {
        const next = !v;
        try { localStorage.setItem('alex_sidebar', next ? 'open' : 'closed'); } catch {}
        return next;
      });
    }
  };

  useEffect(() => {
    const u = getUser();
    setUser(u);
    setMounted(true);
    storeSessionId(sessionId);

    // Load THIS session's chat history (New chat = fresh context).
    // Prefetch the sidebar list in the background so opening it is instant.
    if (u?.email) {
      loadSessionMessages(sessionId);
      refreshSessions();
    } else {
      if (fullPage) {
        setMessages([{ role: 'assistant', text: `Hey there! 👋 I'm **Alex**, your study tutor...` }]);
      }
      setHistoryLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullPage]);

  // Load todos on mount
  useEffect(() => {
    if (!user?.email) return;
    fetch('/api/todos', {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then(r => r.json())
      .then(data => {
        if (data.docs) setTodos(data.docs);
      })
      .catch(() => {});
  }, [user]);

  // Keep the in-memory cache in step with what is on screen (guarded so a
  // chat switch never caches the previous chat under the new id).
  useEffect(() => {
    messagesRef.current = messages;
    if (messages.length > 0 && loadedForRef.current === currentSessionRef.current) {
      msgCache.current.set(currentSessionRef.current, messages);
    }
  }, [messages]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (fullPage && historyLoaded) inputRef.current?.focus();
  }, [fullPage, historyLoaded]);

  // Sends one chat turn. Assistant replies may carry validated component
  // blocks (see the apex-blocks registry) rendered under the text bubble.
  const send = async (text) => {
    const msg = text || input;
    if (!msg.trim() || loading) return;

    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: msg }]);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(user?.email ? { Authorization: `Bearer ${getToken()}` } : {}) },
        body: JSON.stringify({ message: msg, userName: user?.name?.split(' ')[0] || '', sessionEmail: user?.email || '', sessionId }),
      });
      const data = await res.json();

      // Surface the exact AI provider error (server logs are invisible to
      // the dev helping the student) — toast for admins, console for all.
      if (data.aiError) {
        console.warn('[Alex] AI error:', data.aiError);
        if (user?.admin || user?.role === 'admin') {
          toast.error(`Alex AI: ${data.aiError.message || data.aiError.path || 'provider error'}`, { duration: 8000 });
        }
      }

      if (data.messages) {
        setMessages(prev => [...prev, ...data.messages]);
        msgCache.current.set(sessionId, [...messagesRef.current, ...data.messages]);

        // Sidebar freshness without waiting for a refetch: bump this
        // chat to the top with its first message as the title, then
        // reconcile with the server shortly after.
        if (user?.email) {
          const now = new Date().toISOString();
          const firstTitle = msg.replace(/\s+/g, ' ').trim().slice(0, 80) || 'New chat';
          setSessions(prev => {
            const existing = prev.find(s => s.id === sessionId);
            const rest = prev.filter(s => s.id !== sessionId);
            return [{
              ...(existing || { id: sessionId, title: firstTitle, count: 0 }),
              title: existing?.title || firstTitle,
              updatedAt: now,
              count: (existing?.count || 0) + 1 + data.messages.length,
            }, ...rest];
          });
          clearTimeout(refreshTimer.current);
          refreshTimer.current = setTimeout(() => refreshSessions(), 1500);
        }
      } else if (data.error) {
        setMessages(prev => [...prev, { role: 'assistant', text: `Sorry, something went wrong: ${data.error}` }]);
      }

      if (data.quiz) {
        setQuiz(data.quiz);
      }

      // Refresh todos (AI may have modified them)
      if (user?.email) {
        fetch('/api/todos', {
          headers: { Authorization: `Bearer ${getToken()}` },
        })
          .then(r => r.json())
          .then(data => { if (data.docs) setTodos(data.docs); })
          .catch(() => {});
      }
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', text: "Sorry, I couldn't reach the server. Try again!" }]);
    }

    setLoading(false);
  };

  if (!mounted) return null;

  if (fullPage) {
    const openTodos = todos.filter(t => !t.done).length;
    const currentTitle = sessions.find(s => s.id === sessionId)?.title;
    const sidebar = (
      <SidebarContent
        sessions={sessions}
        currentId={sessionId}
        loading={sessionsLoading}
        user={user}
        onSwitch={switchSession}
        onDelete={deleteSession}
        onRename={renameSession}
        onNew={startNewChat}
        onClose={toggleSidebar}
      />
    );
    const actionsBar = (
      <div className="flex shrink-0 gap-2 overflow-x-auto px-5 pb-1 pt-3 lg:px-10">
        <button
          onClick={() => send('Quiz me with a timer')}
          disabled={loading}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-3.5 py-2 text-xs font-bold text-primary transition-all active:scale-95 disabled:opacity-40"
        >
          <Timer className="size-3.5" /> Timer quiz
        </button>
        <button
          onClick={() => setShowTodos(true)}
          className="flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all active:scale-95 hover:bg-muted"
        >
          <ListTodo className="size-3.5" /> Todos{openTodos > 0 ? ` (${openTodos})` : ''}
        </button>
        <button
          onClick={() => { setInput('Explain '); try { inputRef.current?.focus() } catch {} }}
          className="flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all active:scale-95 hover:bg-muted"
        >
          <Lightbulb className="size-3.5" /> Explain a topic
        </button>
        <button
          onClick={() => { setInput('Flashcards on '); try { inputRef.current?.focus() } catch {} }}
          className="flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all active:scale-95 hover:bg-muted"
        >
          <Layers className="size-3.5" /> Flashcards
        </button>
        <button
          onClick={() => { setInput('Practice set on '); try { inputRef.current?.focus() } catch {} }}
          className="flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all active:scale-95 hover:bg-muted"
        >
          <ListChecks className="size-3.5" /> Practice set
        </button>
      </div>
    );
    return (
      <>
        <QuizModal quiz={quiz} onClose={(result) => { setQuiz(null); if (result) send(`/answered ${result.selected} on ${result.courseCode} (${result.correct ? 'correct' : 'wrong'}, correct was ${result.correctAnswer})`); }} />
        {showTodos && <TodoPanel todos={todos} setTodos={setTodos} onClose={() => setShowTodos(false)} />}
        <div className="flex h-dvh w-full">
          {sidebarOpen && (
            <aside className="hidden w-72 shrink-0 border-r bg-muted/30 lg:block">
              {sidebar}
            </aside>
          )}
          {mobileSidebar && (
            <div className="fixed inset-0 z-[100] lg:hidden">
              <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setMobileSidebar(false)} />
              <aside className="absolute inset-y-0 left-0 w-80 max-w-[85vw] border-r bg-background shadow-2xl">
                {sidebar}
              </aside>
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-3 border-b px-5 py-3.5 lg:px-10">
            <button
              onClick={toggleSidebar}
              className="flex size-9 items-center justify-center rounded-xl hover:bg-muted transition-colors"
              title="Toggle chat history"
              aria-label="Toggle chat history"
            >
              <PanelLeft className="size-4 text-muted-foreground" />
            </button>
            <Link href="/" className="flex size-9 items-center justify-center rounded-xl hover:bg-muted transition-colors" aria-label="Back home">
              <ArrowLeft className="size-5 text-muted-foreground" />
            </Link>
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <Orbit className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-bold leading-tight">Alex</div>
              <div className="truncate text-xs text-muted-foreground">{currentTitle || 'AI study companion · timer quizzes · todos'}</div>
            </div>
            <button
              onClick={startNewChat}
              className="flex size-9 items-center justify-center rounded-xl hover:bg-muted transition-colors"
              title="New chat"
              aria-label="Start new chat"
            >
              <SquarePen className="size-4 text-muted-foreground" />
            </button>
            <button
              onClick={() => setShowTodos(true)}
              className="relative flex size-9 items-center justify-center rounded-xl hover:bg-muted transition-colors"
              title="Todos"
            >
              <ListTodo className="size-4 text-muted-foreground" />
              {openTodos > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[8px] font-bold text-primary-foreground">
                  {openTodos}
                </span>
              )}
            </button>
          </div>
          <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col pb-4">
            <ChatPanel messages={messages} loading={loading} historyLoading={!historyLoaded} input={input} setInput={setInput} send={send} listRef={listRef} inputRef={inputRef} actionsBar={actionsBar} />
          </div>
          </div>
        </div>
      </>
    );
  }

  return null;
}
