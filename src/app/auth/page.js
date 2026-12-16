'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { getUser, setUser } from '@/lib/auth';

// Minimal email-first sign-in: type email -> code is emailed ->
// type the 6-digit code (auto-submits) -> signed in. The emailed magic
// link lands here as ?email=&code= and signs in automatically.
// ?next=<path> is honored after a fresh sign-in (admin pages send
// stale sessions back here with their return path).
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
    if (busy) return false;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // Just works: at 6 digits the code submits itself.
  useEffect(() => {
    if (step === 'code' && code.length === 6 && !busy) {
      verify(email.trim().toLowerCase(), code, next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, step]);

  async function sendCode(e) {
    if (e) e.preventDefault();
    const addr = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) { setError('Enter a valid email address.'); return; }
    if (busy) return;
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
      setCode('');
      setStep('code');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const fieldCls = 'w-full rounded-full border border-transparent bg-muted/70 py-3.5 pl-11 pr-4 text-[15px] font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_12%,transparent)]';
  const btnCls = 'mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-60';

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10">
      <div key={step} className="w-full max-w-sm [animation:tab-rise_.35s_ease-out_both]">
        <p className="text-center text-sm font-extrabold tracking-tight">
          Apex<span className="text-primary">.</span>
        </p>

        <h1 className="mt-10 text-center text-[28px] font-bold leading-tight tracking-tight">
          {step === 'email' ? 'Welcome back' : 'Check your email'}
        </h1>
        <p className="mx-auto mt-2 max-w-[300px] text-center text-sm leading-relaxed text-muted-foreground">
          {step === 'email'
            ? 'Enter your email and we will send you a sign-in code. No password needed.'
            : <>We sent a 6-digit code to <span className="font-semibold text-foreground">{email}</span>. It expires in 10 minutes.</>}
        </p>

        {step === 'email' ? (
          <form onSubmit={sendCode} className="mt-8">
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
              {busy ? <Loader2 className="size-[18px] animate-spin" /> : <>Continue <ArrowRight className="size-[18px]" /></>}
            </button>
          </form>
        ) : (
          <>
            <form
              onSubmit={e => { e.preventDefault(); verify(email.trim().toLowerCase(), code, next); }}
              className="mt-8"
            >
              <input
                inputMode="numeric" autoComplete="one-time-code" autoFocus
                placeholder="••••••" maxLength={6} value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, ''))} disabled={busy}
                className="w-full rounded-full border border-transparent bg-muted/70 py-4 text-center text-xl font-bold tracking-[0.5em] outline-none transition-all placeholder:tracking-[0.5em] placeholder:text-muted-foreground/40 focus:border-primary/40 focus:bg-card focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_12%,transparent)]"
              />
              <button type="submit" disabled={busy || code.length < 4} className={btnCls}>
                {busy ? <Loader2 className="size-[18px] animate-spin" /> : <>Sign in <ArrowRight className="size-[18px]" /></>}
              </button>
            </form>
            <div className="mt-5 flex items-center justify-center gap-5 text-[13px]">
              <button type="button" disabled={busy} onClick={() => { setStep('email'); setError(''); setCode(''); }} className="text-muted-foreground transition-colors hover:text-foreground">
                Different email
              </button>
              <span className="size-1 rounded-full bg-muted-foreground/40" />
              <button type="button" disabled={busy} onClick={() => sendCode()} className="font-semibold text-primary transition-opacity hover:opacity-80">
                Resend code
              </button>
            </div>
          </>
        )}

        {error && (
          <p className="mt-4 text-center text-[13px] font-medium text-red-500">{error}</p>
        )}

        <p className="mt-10 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground/80">
          <ShieldCheck className="size-3.5" /> Passwordless sign-in · protected by Apex
        </p>
      </div>
    </div>
  );
}
