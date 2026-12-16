'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Search, ChevronRight, ArrowRight } from 'lucide-react';
import { getUser } from '@/lib/auth';
import { colorFor } from '@/lib/plan-colors';
import { topicDoneCount } from '@/lib/progress';
import { splitBySemester } from '@/lib/semesters';
import SemesterDivider from '@/components/SemesterDivider';
import { Skeleton } from '@/components/ui/skeleton';

// Home = My Courses. No boxes — courses ARE the home.
// Each tap wires straight to its /plan course page.
function Ring({ pct, size = 40 }) {
  const r = (size - 6) / 2
  const c = 2 * Math.PI * r
  const done = pct >= 100
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="4" className="stroke-white/30" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="4" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (Math.min(100, pct) / 100) * c}
          className={done ? 'stroke-green-300' : 'stroke-white'} style={{ transition: 'stroke-dashoffset 0.4s' }} />
      </svg>
      <span className="absolute text-[10px] font-bold text-white">{Math.round(pct)}%</span>
    </span>
  )
}

function HomeCourseBlock({ course, doneIds }) {
  const topics = course.topics || []
  const totalItems = topics.reduce((n, t) => n + (t.items || []).length, 0)
  const doneItems = topics.reduce((n, t) => n + topicDoneCount(t.items, t.id, doneIds), 0)
  const coursePct = totalItems ? Math.round((doneItems / totalItems) * 100) : 0
  const color = colorFor(course.code)
  const slug = String(course.code).toLowerCase().replace(/\s+/g, '')
  return (
    <Link
      key={course.code}
      href={`/${slug}`}
      className="flex w-full items-center gap-3 rounded-3xl p-4 text-left text-white transition-all active:scale-[0.99]"
      style={{ background: `linear-gradient(135deg, ${color}, ${color}CC)` }}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-extrabold">{course.code}</span>
        <span className="block truncate text-xs text-white/75">{course.title}</span>
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/25">
          <span className="block h-full rounded-full bg-white transition-all" style={{ width: `${coursePct}%` }} />
        </span>
        <span className="mt-1.5 block text-[11px] text-white/75">{topics.length} topics · {doneItems}/{totalItems} done</span>
      </span>
      <Ring pct={coursePct} />
      <ChevronRight className="size-5 shrink-0 text-white/70" />
    </Link>
  )
}

export default function HomePage() {
  const router = useRouter()
  const [user, setUser] = useState(null)
  const [planCourses, setPlanCourses] = useState([])
  const [completions, setCompletions] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    const u = getUser()
    setUser(u)
    // Auth is off: logged-out visitors get the general plan (no email).
    const planUrl = u?.email ? '/api/plans?email=' + encodeURIComponent(u.email) : '/api/plans'
    const compUrl = u?.email ? '/api/completions?email=' + encodeURIComponent(u.email) : null
    Promise.all([
      fetch(planUrl, { cache: 'no-store' }).then(r => r.json()).catch(() => null),
      compUrl ? fetch(compUrl, { cache: 'no-store' }).then(r => (Array.isArray(r) ? r : r.json()).catch(() => [])) : Promise.resolve([]),
    ]).then(([plan, comps]) => {
      if (plan?.supported) setPlanCourses(plan.courses || [])
      setCompletions(Array.isArray(comps) ? comps : [])
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  // Bottom-tab re-tap while on home: back to top.
  useEffect(() => {
    function onRetap(e) {
      if (e.detail !== '/') return
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    window.addEventListener('nav:retap', onRetap)
    return () => window.removeEventListener('nav:retap', onRetap)
  }, [])

  // Warm the /search chunk early so tapping Go navigates instantly
  // instead of compiling/downloading the results page on demand.
  useEffect(() => {
    try { router.prefetch?.('/search') } catch {}
  }, [router])

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center overflow-x-hidden bg-background pb-24">
        <div className="space-y-4 w-full max-w-lg px-5">
          <Skeleton className="h-12 w-full rounded-full" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-32 w-full rounded-3xl" />
            <Skeleton className="h-32 w-full rounded-3xl" />
          </div>
          <Skeleton className="h-20 w-full rounded-3xl" />
        </div>
      </div>
    )
  }

  const doneIds = new Set((completions || []).map(c => `${c.topicId}:${c.itemId}`))
  const sortedCourses = [...(planCourses || [])]
    .sort((a, b) => ((b.topics || []).length - (a.topics || []).length))

  // Second-semester courses, same split as /plan
  const { first, second } = splitBySemester(planCourses || [])

  function submitSearch(e) {
    e?.preventDefault?.()
    const needle = q.trim()
    router.push(needle ? `/search?q=${encodeURIComponent(needle)}` : '/search')
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl space-y-4 px-5 pb-28 pt-4">
      {/* Profile review banner lives here when auth returns (fix-up flow was part of /auth). */}
      {!user && (
        <div className="flex items-center gap-4">
          <img src="/black-logo.png" alt="Apex" className="size-12 shrink-0 rounded-xl object-cover dark:hidden" />
          <img src="/white-logo.png" alt="Apex" className="hidden size-12 shrink-0 rounded-xl object-cover dark:block" />
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold truncate">Apex</h1>
            <p className="text-xs text-muted-foreground">Master your exams with past questions</p>
          </div>
        </div>
      )}

      {/* Big search on top — typing + enter jumps to results with the query prefilled */}
      <form onSubmit={submitSearch} className="flex items-center gap-2 rounded-full border bg-card px-4 py-1 shadow-sm focus-within:border-primary/60">
          <button type="submit" aria-label="Search" className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary">
            <Search className="size-[18px]" />
          </button>
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search courses, topics, materials…"
            className="w-full bg-transparent py-2.5 text-sm font-medium outline-none placeholder:text-muted-foreground"
          />
          {!!q.trim() && (
            <button type="submit" aria-label="Go" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <ArrowRight className="size-4" />
            </button>
          )}
        </form>

      {/* My courses — the home. Only the Second Semester divider shows. */}
      {sortedCourses.length > 0 && (
        <section className="space-y-3 pt-1">
          <div className="flex items-baseline justify-end px-1">
            <Link href="/practice" className="flex items-center gap-1 text-xs font-bold text-primary">
              Practice <ChevronRight className="size-3.5" />
            </Link>
          </div>
          {first.map(c => <HomeCourseBlock key={c.code} course={c} doneIds={doneIds} />)}
          {second.length > 0 && <SemesterDivider label="Second Semester" />}
          {second.map(c => <HomeCourseBlock key={c.code} course={c} doneIds={doneIds} />)}
        </section>
      )}

      {(planCourses || []).length === 0 && (
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <p className="text-sm font-bold">No courses yet</p>
          <p className="mx-auto mt-1 max-w-[260px] text-xs text-muted-foreground">Couldn&apos;t load courses — check your connection.</p>
          <button onClick={() => window.location.reload()} className="mt-3 inline-block rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground">
            Retry
          </button>
        </div>
      )}
    </div>
  )
}
