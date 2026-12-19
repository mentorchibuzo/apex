'use client'

// Apex Go — one bold statement, a staircase of five levels, one list of
// what you can add. No card farm: type, steps and whitespace do the work.

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, ArrowRight, Building2, ClipboardCheck, ClipboardList, FileText,
  GraduationCap, Headphones, Layers, NotebookPen, PenLine, PlayCircle, ShieldCheck, Users,
} from 'lucide-react'
import { getUser, getToken } from '@/lib/auth'

// Anyone already on the ladder (contributor and up) has no business on
// the landing page — straight to their console. Role on the stored user
// is the fast path; the /me check covers points-earned tiers the stored
// role doesn't know about yet. Verdict is session-cached so repeat
// visits never flash the landing page.
const LADDER_ROLES = ['editor', 'official', 'admin', 'level_organizer', 'dept_organizer', 'faculty_organizer', 'school_organizer']
export function hasLadderRole(user) {
  return !!user && (!!user.admin || LADDER_ROLES.includes(user.role || ''))
}

const TIERS = [
  { Icon: PenLine, color: '#0284c7', name: 'Contributor', tag: 'everyone starts here', line: 'Upload PDFs, notes, videos, audio & past questions for real gaps.', points: '+10 per live item' },
  { Icon: ShieldCheck, color: '#059669', name: 'Reviewer', tag: 'officials & admins', line: 'Approve, edit, or decline with a reason — contributors sit under you.', points: '+5 per verdict' },
  { Icon: Layers, color: '#4f46e5', name: 'Level Organizer', tag: 'one level in a department', line: 'Owns a single level (e.g. 200 Level) — its courses, topics and people.', points: '150+ pts · limited slots' },
  { Icon: Users, color: '#7c3aed', name: 'Department Organizer', tag: 'one department', line: 'Owns coverage for a single department, every level, until nothing is empty.', points: '300+ pts · limited slots' },
  { Icon: Building2, color: '#e11d48', name: 'Faculty Organizer', tag: 'a whole faculty', line: 'Coordinates department organizers across a faculty.', points: '1,000+ pts · limited slots' },
  { Icon: GraduationCap, color: '#d97706', name: 'School Organizer', tag: 'the whole school', line: 'Owns Apex Go end to end — 100 Level to Postgraduate.', points: '2,500+ pts · limited slots' },
]

const CATEGORIES = [
  { Icon: FileText, color: '#0284c7', name: 'PDFs', note: 'Lecture PDFs & handouts' },
  { Icon: NotebookPen, color: '#d97706', name: 'Notes', note: 'Written study notes' },
  { Icon: PlayCircle, color: '#e11d48', name: 'Videos', note: 'Lessons matched to topics' },
  { Icon: Headphones, color: '#059669', name: 'Audio', note: 'Chapter audio & audiobooks' },
  { Icon: ClipboardList, color: '#7c3aed', name: 'Past questions', note: 'One question or a whole paper' },
  { Icon: ClipboardCheck, color: '#0d9488', name: 'Verification', note: 'Confirm what’s already there is right' },
]

export default function ApexGoPage() {
  const router = useRouter()
  const [signedIn, setSignedIn] = useState(false)
  useEffect(() => {
    const user = getUser()
    if (!user?.token) return
    setSignedIn(true)
    if (hasLadderRole(user)) { router.replace('/contributors'); return }
    let cached = false
    try { cached = sessionStorage.getItem('apex_go_attained') === '1' } catch {}
    if (cached) { router.replace('/contributors'); return }
    const token = getToken()
    if (!token) return
    let alive = true
    fetch('/api/contributors/me', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!alive || !d) return
        if (d.applied || d.isReviewer || d.tiers?.length) {
          try { sessionStorage.setItem('apex_go_attained', '1') } catch {}
          router.replace('/contributors')
        }
      })
      .catch(() => {})
    return () => { alive = false }
  }, [router])

  const ctaHref = signedIn ? '/contributors' : '/auth?next=/contributors'

  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-28 pt-5 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8">
      <div className="page-enter mx-auto w-full max-w-2xl">
        <div className="flex items-center gap-2">
          <Link href="/" aria-label="Back home" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
            <ArrowLeft className="size-4" />
          </Link>
          <p className="text-[15px] font-extrabold tracking-tight">apex<span className="text-[#ff9f43]">.</span></p>
        </div>

        <h1 className="mt-12 text-[40px] font-extrabold leading-[1.04] tracking-tight sm:text-6xl">
          Build the bank.
          <br />
          <span className="text-[#ff7a3d]">Climb the ladder.</span>
        </h1>
        <p className="mt-5 max-w-md text-[15px] leading-relaxed text-muted-foreground">
          Apex Go turns students into the authors of their own course bank. Upload what’s
          missing, reviewers keep it honest, organizers make sure nothing stays empty.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Link href={ctaHref} className="flex items-center gap-1.5 rounded-full bg-[#ff7a3d] px-6 py-3 text-sm font-extrabold text-white shadow-sm transition-all hover:opacity-90 active:scale-[0.98]">
            {signedIn ? 'Open your workspace' : 'Become a contributor'} <ArrowRight className="size-4" />
          </Link>
          <a href="#ladder" className="text-sm font-extrabold text-[#ff7a3d] underline-offset-4 hover:underline">See the six levels</a>
        </div>

        {/* The ladder — ascending step platforms */}
        <section id="ladder" className="mt-12 scroll-mt-8">
          <h2 className="text-2xl font-extrabold tracking-tight">Six levels. One climb.</h2>
          <div className="mt-4 space-y-3">
            {TIERS.map((t, i) => (
              <div key={t.name} className="rise-in relative overflow-hidden rounded-2xl border p-4 sm:p-5" style={{ animationDelay: `${i * 80}ms`, marginLeft: `${i * 14}px`, background: `color-mix(in srgb, ${t.color} 7%, transparent)`, borderColor: `color-mix(in srgb, ${t.color} 28%, transparent)` }}>
                <span aria-hidden="true" className="pointer-events-none absolute -right-1 top-1 select-none text-[64px] font-extrabold leading-none" style={{ color: `color-mix(in srgb, ${t.color} 16%, transparent)` }}>{String(i + 1).padStart(2, '0')}</span>
                <div className="relative flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full text-white shadow-sm" style={{ background: t.color }}>
                    <t.Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-extrabold leading-snug">
                      {t.name} <span className="ml-1 text-xs font-bold" style={{ color: t.color }}>{t.tag}</span>
                    </p>
                    <p className="mt-0.5 max-w-md text-sm leading-relaxed text-muted-foreground">{t.line}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-background/80 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">{t.points}</span>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Reviewers are unlimited (appointed as Officials). Organizer tiers have slots set by the tier above — a guaranteed minimum, expandable to make room for people below.
          </p>
        </section>

        {/* What you can add — plain divided list */}
        <section className="mt-12">
          <h2 className="text-2xl font-extrabold tracking-tight">What you can add</h2>
          <div className="mt-2 divide-y">
            {CATEGORIES.map(c => (
              <div key={c.name} className="flex items-center gap-3 py-3.5">
                <c.Icon className="size-5 shrink-0" style={{ color: c.color }} />
                <span className="text-sm font-extrabold">{c.name}</span>
                <span className="ml-auto text-right text-sm text-muted-foreground">{c.note}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            For every course, 100 Level to Postgraduate — tasks appear wherever the bank is empty.
          </p>
        </section>

        {/* Close */}
        <section className="mt-16">
          <h2 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            Your school’s bank<br />is <span className="text-[#ff7a3d]">yours to fill.</span>
          </h2>
          <Link href={ctaHref} className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-[#ff7a3d] px-6 py-3 text-sm font-extrabold text-white shadow-sm transition-all hover:opacity-90 active:scale-[0.98]">
            {signedIn ? 'Open your workspace' : 'Become a contributor'} <ArrowRight className="size-4" />
          </Link>
        </section>
      </div>
    </div>
  )
}
