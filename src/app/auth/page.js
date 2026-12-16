'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, KeyRound, ArrowRight, Loader2, ShieldCheck } from 'lucide-react';
import { getUser, setUser } from '@/lib/auth';

// Email-first sign-in: POST /api/auth/send-code emails a 6-digit code,
// POST /api/auth/verify-code returns the standard Apex session (JWT +
// admin flag). The emailed magic link lands here as ?email=&code= and
// signs in automatically. ?next=<path> is honored after a fresh sign-in
// (admin pages send stale sessions back here with their return path).
function safeNext(raw) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/auth')) return null;
  return raw;
}

export default function AuthPage() {
  const router = useRouter();
  const [step, setStep] = useState('email'); // email | code
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [next, setNext] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const startedRef = useRef(false);

  async function verify(addr, digits, returnTo) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: addr, code: digits }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) throw new Error(data.error || 'Sign-in failed — try again.');
      setUser({
        id: data.id, email: data.email, school: data.school || '', department: data.department || '',
        level: data.level || '', admin: !!data.admin, verified: !!data.verified, name: data.name || '',
        avatar: data.avatar || '', avatarConfig: data.avatarConfig || null, role: data.role || 'student',
        token: data.token,
      });
      router.replace(returnTo || (data.admin ? '/admin' : '/'));
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Magic link (?email=&code=) signs in on arrival; an existing session
  // just bounces home (admin pages clear stale sessions before sending
  // users here, so a present token means a live one).
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const q = new URLSearchParams(window.location.search);
    const returnTo = safeNext(q.get('next'));
    setNext(returnTo);
    const mEmail = q.get('email');
    const mCode = q.get('code');
    if (mEmail && mCode) {
      setEmail(mEmail);
      setStep('code');
      verify(mEmail, mCode, returnTo);
      return;
    }
    if (getUser()?.token) router.replace('/');
  }, [router]);

  async function sendCode(e) {
    e.preventDefault();
    const addr = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) { setError('Enter a valid email address.'); return; }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: addr }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send code — try again.');
      setEmail(addr);
      setStep('code');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e) {
    e.preventDefault();
    const digits = code.replace(/\D/g, '');
    if (digits.length < 4) { setError('Enter the code from your email.'); return; }
    await verify(email.trim().toLowerCase(), digits, next);
  }

  const inputCls = 'w-full rounded-xl border bg-background px-3 py-2.5 text-sm font-semibold outline-none focus:border-primary';

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <ShieldCheck className="size-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold leading-tight">Sign in to Apex</h1>
              <p className="text-[11px] text-muted-foreground">
                {step === 'email' ? 'We’ll email you a 6-digit code — no password.' : `Code sent to ${email}`}
              </p>
            </div>
          </div>

          {error && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-600">{error}</p>
          )}

          {step === 'email' ? (
            <form onSubmit={sendCode} className="mt-4 space-y-2">
              <label className="relative block">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input type="email" inputMode="email" autoComplete="email" placeholder="you@example.com"
                  value={email} onChange={e => setEmail(e.target.value)} className={inputCls + ' pl-9'} disabled={busy} />
              </label>
              <button type="submit" disabled={busy}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-60">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <>Email me a code <ArrowRight className="size-4" /></>}
              </button>
            </form>
          ) : (
            <form onSubmit={submitCode} className="mt-4 space-y-2">
              <label className="relative block">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" maxLength={6}
                  value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} className={inputCls + ' pl-9 tracking-[0.3em]'} disabled={busy} />
              </label>
              <button type="submit" disabled={busy}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-60">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <>Sign in <ArrowRight className="size-4" /></>}
              </button>
              <div className="flex items-center justify-between pt-1 text-[11px] font-bold">
                <button type="button" disabled={busy} onClick={() => { setStep('email'); setError(''); }} className="text-muted-foreground">Use a different email</button>
                <button type="button" disabled={busy} onClick={sendCode} className="text-primary">Resend code</button>
              </div>
            </form>
          )}
        </div>
        <p className="mt-3 text-center text-[11px] text-muted-foreground">Code expires in 10 minutes.</p>
      </div>
    </div>
  );
}
