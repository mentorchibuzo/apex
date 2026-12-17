'use client'

// Apex Go landing: what the contribution program is, the five levels
// (Contributor → Reviewer → Department / Faculty / School Organizer),
// the categories you can add, and how points work — clean cards, one
// accent color per tier, no walls of text.

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  ArrowLeft, ArrowRight, Building2, ClipboardCheck, ClipboardList, FileText,
  GraduationCap, Headphones, NotebookPen, PenLine, PlayCircle, Rocket,
  ShieldCheck, TrendingUp, Upload, Users,
} from 'lucide-react'
import { getUser } from '@/lib/auth'

const TIERS = [
  {
    Icon: PenLine, tint: 'bg-sky-500/10 text-sky-600', name: 'Contributor', tag: 'Where everyone starts',
    points: '+10 pts per live item',
    do: ['Upload PDFs, write notes, add videos & audio, or paste whole past papers', 'Pick up tasks generated from real gaps in your department’s courses', 'Track every submission’s stage in your contribution history'],
  },
  {
    Icon: ShieldCheck, tint: 'bg-emerald-500/10 text-emerald-600', name: 'Reviewer', tag: 'Officials & admins',
    points: '+5 pts per verdict — approve or decline',
    do: ['Review what contributors pushed: approve, decline with a reason, or edit it first', 'Same points either way — you’re paid for the work, not the outcome', 'Contributors sit under reviewers; nobody reviews their own work'],
  },
  {
    Icon: Users, tint: 'bg-violet-500/10 text-violet-600', name: 'Department Organizer', tag: 'Runs one department',
    points: 'Invited · proven coverage in your department',
    do: ['Owns gap coverage for one department (e.g. Computer Science, all levels)', 'Coordinates its contributors and reviewers until no topic is empty', 'Reports department readiness to the faculty organizer'],
  },
  {
    Icon: Building2, tint: 'bg-rose-500/10 text-rose-600', name: 'Faculty Organizer', tag: 'Coordinates a whole faculty',
    points: 'Invited · proven coverage across departments',
    do: ['Coordinates department organizers across a faculty (e.g. all of Sciences)', 'Balances effort so no department is left without reviewers', 'Owns faculty-level drives — exam-season pushes and new-course launches'],
  },
  {
    Icon: GraduationCap, tint: 'bg-amber-500/10 text-amber-600', name: 'School Organizer', tag: 'Whole-school coverage',
    points: 'Invited · trusted across the school',
    do: ['Owns Apex Go for the entire school — every faculty, department and level', 'Sets coverage priorities and signs off organizer appointments', 'Keeps the bank complete from 100 Level to Postgraduate'],
  },
]

const CATEGORIES = [
  { Icon: FileText, tint: 'bg-sky-500/10 text-sky-600', name: 'PDFs', note: 'Lecture PDFs & handouts linked to course topics' },
  { Icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600', name: 'Notes', note: 'Written study notes in the full-screen editor' },
  { Icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600', name: 'Videos', note: 'Lessons matched to the topics students actually study' },
  { Icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600', name: 'Audio', note: 'Chapter audio & audiobooks for revision on the go' },
  { Icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600', name: 'Past questions', note: 'One question or a whole paper — structured, then reviewed' },
  { Icon: ClipboardCheck, tint: 'bg-teal-500/10 text-teal-600', name: 'Verification', note: 'Check existing materials and confirm what’s accurate' },
]

const STEPS = [
  { Icon: Upload, tint: 'bg-sky-500/10 text-sky-600', title: 'Upload', note: 'Claim a task for a real gap — a topic with no PDF, no video, no notes or no past questions.' },
  { Icon: ShieldCheck, tint: 'bg-emerald-500/10 text-emerald-600', title: 'Review', note: 'A reviewer approves, edits, or declines with a reason. You watch the stage change live in your history.' },
  { Icon: TrendingUp, tint: 'bg-amber-500/10 text-amber-600', title: 'Earn & rise', note: 'Live work earns points on the leaderboard — and proven contributors get invited up the ladder.' },
]

const LEVELS = ['100 Level', '200 Level', '300 Level', '400 Level', '500 Level', '600 Level', '700 Level', 'Postgraduate']

export default function ApexGoPage() {
  const [signedIn, setSignedIn] = useState(false)
  useEffect(() => { setSignedIn(!!getUser()?.token) }, [])

  const ctaHref = signedIn ? '/contributors' : '/auth?next=/contributors'
  const ctaLabel = signedIn ? 'Open your workspace' : 'Become a contributor'

  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-3 pb-24 pt-5 sm:px-4 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8">
      <div className="page-enter mx-auto w-full max-w-3xl">
        <div className="flex items-center gap-2">
          <Link href="/" aria-label="Back home" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
            <ArrowLeft className="size-4" />
          </Link>
          <p className="text-[15px] font-extrabold tracking-tight">apex<span className="text-[#ff9f43]">.</span></p>
          <span className="rounded-full bg-[#ff9f43]/15 px-2.5 py-1 text-[11px] font-extrabold text-[#c26a00] dark:text-[#ff9f43]">Go</span>
        </div>

        {/* Hero */}
        <section className="mt-6 rounded-3xl p-6 text-white sm:p-8" style={{ background: 'linear-gradient(135deg, #ff9f43, #ff7a3d)' }}>
          <span className="flex size-12 items-center justify-center rounded-2xl bg-white/20"><Rocket className="size-6" /></span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Apex Go</h1>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-white/85">
            Students build the bank that teaches the next class. Upload what’s missing, review
            each other’s work, and climb from contributor to school organizer.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={ctaHref} className="flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-[#c26a00] transition-transform active:scale-[0.98]">
              {ctaLabel} <ArrowRight className="size-4" />
            </Link>
            <Link href="/leaderboard" className="flex items-center rounded-full border border-white/50 px-5 py-2.5 text-sm font-extrabold text-white transition-colors hover:bg-white/10">
              See who’s leading
            </Link>
          </div>
          <div className="mt-5 flex flex-wrap gap-1.5">
            {['5 levels to climb', 'PDFs · Notes · Video · Audio · Past questions', 'Every verdict reviewed'].map(s => (
              <span key={s} className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold">{s}</span>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="mt-8">
          <h2 className="text-base font-extrabold tracking-tight">How it works</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.title} className="rounded-3xl border bg-card p-4">
                <span className={`flex size-10 items-center justify-center rounded-2xl ${s.tint}`}><s.Icon className="size-5" /></span>
                <p className="mt-3 text-sm font-extrabold">{i + 1}. {s.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{s.note}</p>
              </div>
            ))}
          </div>
        </section>

        {/* The ladder */}
        <section className="mt-8">
          <h2 className="text-base font-extrabold tracking-tight">The five levels</h2>
          <p className="mt-1 text-sm text-muted-foreground">Start at the bottom. Each level unlocks the next rung of trust.</p>
          <div className="mt-3 space-y-3">
            {TIERS.map((t, i) => (
              <div key={t.name} className="flex gap-3">
                <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${t.tint}`}><t.Icon className="size-5" /></span>
                <div className="min-w-0 flex-1 rounded-3xl border bg-card p-4">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <p className="text-sm font-extrabold">{i + 1}. {t.name}</p>
                    <span className="text-[11px] font-bold text-muted-foreground">{t.tag}</span>
                    <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold">{t.points}</span>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {t.do.map(d => (
                      <li key={d} className="flex gap-2 text-[13px] leading-relaxed text-muted-foreground">
                        <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-muted-foreground/40" /> <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Organizer tiers are invited roles appointed by admins as coverage proves out; reviewers are appointed as Officials. Contributor and Reviewer flows are live today.
          </p>
        </section>

        {/* Categories */}
        <section className="mt-8">
          <h2 className="text-base font-extrabold tracking-tight">What you can add</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {CATEGORIES.map(c => (
              <div key={c.name} className="flex items-start gap-3 rounded-3xl border bg-card p-4">
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${c.tint}`}><c.Icon className="size-5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold">{c.name}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{c.note}</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Levels covered */}
        <section className="mt-8 rounded-3xl border bg-card p-5">
          <h2 className="text-base font-extrabold tracking-tight">Every level, every department</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Tasks are generated per course and topic from the real curriculum — if a topic has no
            PDF, video, notes or past questions yet, it becomes a task for your department.
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {LEVELS.map(l => (
              <span key={l} className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-extrabold text-primary">{l}</span>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="mt-8 rounded-3xl p-6 text-white sm:p-8" style={{ background: 'linear-gradient(135deg, #ff9f43, #ff7a3d)' }}>
          <h2 className="text-xl font-extrabold tracking-tight">Ready to build your school’s bank?</h2>
          <p className="mt-1 max-w-md text-sm leading-relaxed text-white/85">
            One tap makes you a contributor today. Reviewers are appointed from proven contributors.
          </p>
          <Link href={ctaHref} className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-[#c26a00] transition-transform active:scale-[0.98]">
            {ctaLabel} <ArrowRight className="size-4" />
          </Link>
        </section>
      </div>
    </div>
  )
}
