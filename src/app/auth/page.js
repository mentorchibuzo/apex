'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, Mail } from 'lucide-react';
import { getUser, setUser } from '@/lib/auth';

// Minimal sign-in: type your email, you're in — no code, no password
// (temporary while the auth wall is disabled; see
// /api/auth/email-login). ?next=<path> is honored after sign-in
// (admin pages send stale sessions back here with their return path).
function safeNext(raw) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/auth')) return null;
  return raw;
}

export default function AuthPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [next, setNext] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Already signed in -> bounce home (admin pages clear stale sessions
  // before sending users here, so a present token means a live one).
  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get('next')));
    if (getUser()?.token) router.replace('/');
  }, [router]);

  async function signIn(e) {
    e.preventDefault();
    const addr = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) { setError('Enter a valid email address.'); return; }
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/email-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: addr }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) throw new Error(data.error || 'Sign-in failed — try again.');
      setUser({
        id: data.id, email: data.email, school: data.school || '', department: data.department || '',
        level: data.level || '', admin: !!data.admin, verified: !!data.verified, name: data.name || '',
        avatar: data.avatar || '', avatarConfig: data.avatarConfig || null, role: data.role || 'student',
        token: data.token,
      });
      router.replace(next || (data.admin ? '/admin' : '/'));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const fieldCls = 'w-full rounded-full border border-transparent bg-muted/70 py-3.5 pl-11 pr-4 text-[15px] font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_12%,transparent)]';
  const btnCls = 'mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-60';

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm [animation:tab-rise_.35s_ease-out_both]">
        <p className="text-center text-sm font-extrabold tracking-tight">
          Apex<span className="text-primary">.</span>
        </p>

        <h1 className="mt-10 text-center text-[28px] font-bold leading-tight tracking-tight">
          Welcome back
        </h1>
        <p className="mx-auto mt-2 max-w-[300px] text-center text-sm leading-relaxed text-muted-foreground">
          Enter your email and you are in. That is it.
        </p>

        <form onSubmit={signIn} className="mt-8">
          <label className="relative block">
            <Mail className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <input
              type="email" inputMode="email" autoComplete="email" autoFocus
              placeholder="you@example.com" value={email}
              onChange={e => setEmail(e.target.value)} disabled={busy}
              className={fieldCls}
            />
          </label>
          <button type="submit" disabled={busy} className={btnCls}>
            {busy ? <Loader2 className="size-[18px] animate-spin" /> : <>Sign in <ArrowRight className="size-[18px]" /></>}
          </button>
        </form>

        {error && (
          <p className="mt-4 text-center text-[13px] font-medium text-red-500">{error}</p>
        )}
      </div>
    </div>
  );
}
