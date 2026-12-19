'use client';

import { useState, useEffect, useRef, Fragment } from 'react';
import { Send, ArrowLeft, Check, Plus, Trash2, Timer, ListTodo, Lightbulb, Orbit, History, SquarePen } from 'lucide-react';
import Link from 'next/link';
import { getUser, getToken } from '@/lib/auth';
import { toast } from 'sonner';
import QuizModal from '@/components/QuizModal';
import ApexBlocks from './apex-blocks/ApexBlocks';

const WELCOME = `Hey there! 👋 I'm **Alex**, your study tutor. I can help you practice with past questions, explain concepts, quiz you with a timer, and manage your todo list.\n\nTry:\n• *"Quiz me on PHY 102"*\n• *"Explain citizenship"*\n• *"Create my semester roadmap"*\n• *"Add review notes to my todo"*`;

function newSessionId() {
  try { return crypto.randomUUID() } catch { return `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` }
}
function storedSessionId() {
  try { return localStorage.getItem('alex_session') || null } catch { return null }
}
function storeSessionId(id) {
  try { localStorage.setItem('alex_session', id) } catch {}
}

function SessionPanel({ sessions, currentId, loading, onSwitch, onDelete, onNew, onClose }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-5 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="relative w-full max-w-md rounded-3xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <span className="text-sm font-bold">Chat history</span>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors" aria-label="Close history">
            <ArrowLeft className="size-4" />
          </button>
        </div>
        <div className="p-3">
          <button
            onClick={onNew}
            className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-sm font-extrabold text-primary-foreground transition hover:opacity-90 active:scale-[0.98]"
          >
            <SquarePen className="size-4" /> New chat
          </button>
          <div className="max-h-80 space-y-1.5 overflow-y-auto">
            {loading && !sessions.length && <p className="py-6 text-center text-sm text-muted-foreground">Loading chats…</p>}
            {!loading && sessions.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No saved chats yet.</p>}
            {sessions.map(s => (
              <div
                key={s.id}
                className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 transition-colors ${s.id === currentId ? 'border-primary/40 bg-primary/5' : 'hover:bg-muted/60'}`}
              >
                <button onClick={() => onSwitch(s.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-bold">{s.title}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    {s.updatedAt ? new Date(s.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''} · {s.count} msg{s.count === 1 ? '' : 's'}
                    {s.id === currentId ? ' · this chat' : ''}
                  </span>
                </button>
                <button onClick={() => onDelete(s.id)} aria-label={`Delete chat ${s.title}`} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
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

function ChatPanel({ messages, loading, input, setInput, send, listRef, inputRef, actionsBar }) {
  return (
    <>
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4 lg:px-10 lg:py-6">
        {messages.map((m, i) => (
          <Fragment key={i}>
          <div className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed lg:max-w-[75%] lg:px-5 lg:py-3 lg:text-[15px] ${
              m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted/70 text-foreground'
            }`}>
              <div className="[&_strong]:font-semibold whitespace-pre-wrap">
                {m.text}
              </div>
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
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [showSessions, setShowSessions] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const loadSessionMessages = async (sid) => {
    try {
      const r = await fetch(`/api/chat?sessionId=${encodeURIComponent(sid)}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await r.json().catch(() => ({}));
      if (data.messages?.length > 0) {
        setMessages(data.messages);
      } else if (fullPage) {
        setMessages([{ role: 'assistant', text: WELCOME }]);
      }
    } catch {
      if (fullPage) setMessages([{ role: 'assistant', text: WELCOME }]);
    }
    setHistoryLoaded(true);
  };

  const startNewChat = () => {
    const id = newSessionId();
    setSessionId(id);
    storeSessionId(id);
    setMessages([{ role: 'assistant', text: WELCOME }]);
    setShowSessions(false);
    try { inputRef.current?.focus() } catch {}
  };

  const switchSession = async (id) => {
    setSessionId(id);
    storeSessionId(id);
    setShowSessions(false);
    setHistoryLoaded(false);
    await loadSessionMessages(id);
  };

  const deleteSession = async (id) => {
    try {
      await fetch(`/api/chat?sessionId=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
      });
    } catch {}
    setSessions(prev => prev.filter(s => s.id !== id));
    if (id === sessionId) startNewChat();
  };

  const openSessions = async () => {
    setShowSessions(true);
    setSessionsLoading(true);
    try {
      const r = await fetch('/api/chat?sessions=1', { headers: { Authorization: `Bearer ${getToken()}` } });
      const d = await r.json().catch(() => ({}));
      if (Array.isArray(d.sessions)) setSessions(d.sessions);
    } catch {}
    setSessionsLoading(false);
  };

  useEffect(() => {
    const u = getUser();
    setUser(u);
    setMounted(true);
    storeSessionId(sessionId);

    // Load THIS session's chat history (New chat = fresh context).
    if (u?.email) {
      loadSessionMessages(sessionId);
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
      </div>
    );
    return (
      <>
        <QuizModal quiz={quiz} onClose={(result) => { setQuiz(null); if (result) send(`/answered ${result.selected} on ${result.courseCode} (${result.correct ? 'correct' : 'wrong'}, correct was ${result.correctAnswer})`); }} />
        {showTodos && <TodoPanel todos={todos} setTodos={setTodos} onClose={() => setShowTodos(false)} />}
        {showSessions && (
          <SessionPanel
            sessions={sessions}
            currentId={sessionId}
            loading={sessionsLoading}
            onSwitch={switchSession}
            onDelete={deleteSession}
            onNew={startNewChat}
            onClose={() => setShowSessions(false)}
          />
        )}
        <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col pb-4 lg:max-w-none">
          <div className="flex shrink-0 items-center gap-3 border-b px-5 py-3.5 lg:px-10">
            <Link href="/" className="flex size-9 items-center justify-center rounded-xl hover:bg-muted transition-colors" aria-label="Back home">
              <ArrowLeft className="size-5 text-muted-foreground" />
            </Link>
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <Orbit className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-bold leading-tight">Alex</div>
              <div className="truncate text-xs text-muted-foreground">AI study companion · timer quizzes · todos</div>
            </div>
            <button
              onClick={openSessions}
              className="flex size-9 items-center justify-center rounded-xl hover:bg-muted transition-colors"
              title="Chat history"
              aria-label="Chat history"
            >
              <History className="size-4 text-muted-foreground" />
            </button>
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
          <ChatPanel messages={messages} loading={loading} input={input} setInput={setInput} send={send} listRef={listRef} inputRef={inputRef} actionsBar={actionsBar} />
        </div>
      </>
    );
  }

  return null;
}
