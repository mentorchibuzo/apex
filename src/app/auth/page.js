'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, ChevronDown, Loader2, Mail } from 'lucide-react';
import { getUser, setUser, apiPutProfile, refreshStoredUser } from '@/lib/auth';
import { DEPARTMENTS, LEVELS } from '@/lib/departments';
import NIGERIAN_UNIVERSITIES from '@/lib/universities';
import { reviewProfile } from '@/lib/profile-review';

// Minimal sign-in: type your email, you're in — no code, no password
// (temporary while the auth wall is disabled; see
// /api/auth/email-login). New or incomplete profiles then continue
// through a short setup wizard (school → department → level, only the
// steps actually missing) before landing. ?next=<path> is honored
// after sign-in (admin pages send stale sessions back here).
function safeNext(raw) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/auth')) return null;
  return raw;
}

const STEP_DEFS = {
  school: { label: 'School', options: NIGERIAN_UNIVERSITIES, placeholder: 'Select school', hint: 'Choose your university.' },
  department: { label: 'Department', options: DEPARTMENTS, placeholder: 'Select department', hint: 'Pick the department you study under.' },
  level: { label: 'Level', options: LEVELS, placeholder: 'Select level', hint: 'Your current level — this personalizes your courses.' },
};

function WizardField({ label, value, onChange, options, placeholder }) {
  return (
    <label className="block text-left">
      <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="relative block">
        <select value={value} onChange={onChange} autoFocus className="w-full appearance-none rounded-full border border-transparent bg-muted/70 py-3.5 pl-4 pr-10 text-[15px] font-medium outline-none transition-all focus:border-primary/40 focus:bg-card">
          <option value="">{placeholder}</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      </span>
    </label>
  );
}

export default function AuthPage() {
  const router = useRouter();
  const [step, setStep] = useState('email'); // email | setup
  const [email, setEmail] = useState('');
  const [next, setNext] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pendingDest, setPendingDest] = useState('/');
  const [setup, setSetup] = useState({ school: '', department: '', level: '' });
  const [wizSteps, setWizSteps] = useState([]);
  const [wizIdx, setWizIdx] = useState(0);

  // Already signed in -> heal the stored role/admin, then honor ?next
  // (dumping to '/' here caused pass-through loops: gated page -> /auth
  // -> home -> gated page...). No token: stay and show the form.
  useEffect(() => {
    const nx = safeNext(new URLSearchParams(window.location.search).get('next'));
    setNext(nx);
    if (getUser()?.token) {
      refreshStoredUser(true).then(() => router.replace(nx || '/'));
    }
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
      const dest = next || (data.admin ? '/admin' : '/');
      // New/incomplete profile? Walk the missing pieces as a short
      // wizard instead of landing half-configured. Valid existing
      // values are pre-selected and their steps skipped entirely.
      const rev = reviewProfile(data);
      const needed = [];
      if (rev.needsSchool) needed.push('school');
      if (rev.needsDept) needed.push('department');
      if (rev.needsLevel) needed.push('level');
      if (needed.length) {
        setPendingDest(dest);
        setSetup({
          school: rev.needsSchool ? '' : (data.school || ''),
          department: rev.needsDept ? '' : (data.department || ''),
          level: rev.needsLevel ? '' : (data.level || ''),
        });
        setWizSteps(needed);
        setWizIdx(0);
        setStep('setup');
        setBusy(false);
        return;
      }
      router.replace(dest);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function saveSetup(e) {
    e.preventDefault();
    if (!setup.school) { setError('Please select your school.'); return; }
    if (!setup.department) { setError('Please select your department.'); return; }
    if (!setup.level) { setError('Please select your level.'); return; }
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await apiPutProfile({ school: setup.school, department: setup.department, level: setup.level });
      const fresh = getUser();
      if (fresh) setUser({ ...fresh, school: data.school, department: data.department, level: data.level });
      router.replace(pendingDest);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const current = wizSteps[wizIdx] ? STEP_DEFS[wizSteps[wizIdx]] : null;
  const isLast = wizIdx >= wizSteps.length - 1;

  function advance(e) {
    e.preventDefault();
    if (!current || !setup[wizSteps[wizIdx]]) return;
    if (!isLast) { setWizIdx(wizIdx + 1); setError(''); return; }
    saveSetup(e);
  }

  const fieldCls = 'w-full rounded-full border border-transparent bg-muted/70 py-3.5 pl-11 pr-4 text-[15px] font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_12%,transparent)]';
  const btnCls = 'mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-60';

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10">
      <div key={step === 'setup' ? `setup-${wizIdx}` : 'email'} className="w-full max-w-sm [animation:tab-rise_.35s_ease-out_both]">
        <p className="text-center text-sm font-extrabold tracking-tight">
          Apex<span className="text-primary">.</span>
        </p>

        {step === 'email' ? (
          <>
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
          </>
        ) : current ? (
          <>
            <h1 className="mt-10 text-center text-[28px] font-bold leading-tight tracking-tight">
              Set up your profile
            </h1>
            <p className="mx-auto mt-2 max-w-[300px] text-center text-sm leading-relaxed text-muted-foreground">
              A few quick choices so Apex fits your courses from day one.
            </p>

            <div className="mx-auto mt-6 flex max-w-[200px] gap-1.5">
              {wizSteps.map((s, i) => (
                <span key={s} className={'h-1 flex-1 rounded-full transition-colors ' + (i <= wizIdx ? 'bg-primary' : 'bg-muted')} />
              ))}
            </div>
            <p className="mt-2 text-center text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Step {wizIdx + 1} of {wizSteps.length} — {current.label}
            </p>

            <form onSubmit={advance} className="mt-6">
              <WizardField
                label={current.label}
                value={setup[wizSteps[wizIdx]] || ''}
                onChange={e => setSetup(s => ({ ...s, [wizSteps[wizIdx]]: e.target.value }))}
                options={current.options}
                placeholder={current.placeholder}
              />
              <p className="mt-2 text-center text-xs text-muted-foreground">{current.hint}</p>
              <button type="submit" disabled={busy || !setup[wizSteps[wizIdx]]} className={btnCls}>
                {busy ? <Loader2 className="size-[18px] animate-spin" /> : isLast ? <>Finish <ArrowRight className="size-[18px]" /></> : <>Continue <ArrowRight className="size-[18px]" /></>}
              </button>
              <div className="mt-3 flex items-center justify-between">
                <button
                  type="button" disabled={busy || wizIdx === 0}
                  onClick={() => { setWizIdx(wizIdx - 1); setError(''); }}
                  className="flex items-center gap-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-0"
                >
                  <ArrowLeft className="size-3.5" /> Back
                </button>
                <button type="button" disabled={busy} onClick={() => router.replace(pendingDest)}
                  className="text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
                  Skip for now
                </button>
              </div>
            </form>
          </>
        ) : null}

        {error && (
          <p className="mt-4 text-center text-[13px] font-medium text-red-500">{error}</p>
        )}
      </div>
    </div>
  );
}
