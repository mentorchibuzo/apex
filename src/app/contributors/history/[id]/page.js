'use client'

// Contribution history: one of my uploads with its review state, points,
// version timeline and details. Data from /api/contributors/history/[id]
// (owner-only). Reached by tapping a row under “My contributions”.

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter, useParams } from 'next/navigation'
import {
  ArrowLeft, Ban, CheckCircle2, ClipboardList, Clock, ExternalLink, FileText, Headphones,
  Lock, NotebookPen, PlayCircle, XCircle,
} from 'lucide-react'
import { getUser, getToken } from '@/lib/auth'
import { colorFor } from '@/lib/plan-colors'

function kindIcon(kind) {
  if (kind === 'question') return { Icon: ClipboardList, tint: 'bg-violet-500/10 text-violet-600', label: 'Past question' }
  if (kind === 'video') return { Icon: PlayCircle, tint: 'bg-rose-500/10 text-rose-600', label: 'Video' }
  if (kind === 'audio') return { Icon: Headphones, tint: 'bg-emerald-500/10 text-emerald-600', label: 'Audio' }
  if (kind === 'pdf') return { Icon: FileText, tint: 'bg-sky-500/10 text-sky-600', label: 'PDF' }
  if (kind === 'notes') return { Icon: NotebookPen, tint: 'bg-amber-500/10 text-amber-600', label: 'Notes' }
  return { Icon: FileText, tint: 'bg-muted text-muted-foreground', label: 'File' }
}

function onColor(hex) {
  const n = parseInt(String(hex).slice(1), 16)
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.62 ? '#191613' : '#ffffff'
}

function fmtDate(d) {
  if (!d) return ''
  const dt = new Date(d)
  return isNaN(dt) ? '' : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function fmtSize(n) {
  if (!Number.isFinite(n) || n <= 0) return null
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

// Review state → banner look + copy. Mirrors the chips on /contributors.
function stateMeta(item) {
  if (item.status === 'pending') return {
    key: 'pending', Icon: Clock, label: 'In review',
    box: 'border-amber-500/30 bg-amber-500/10', word: 'text-amber-700 dark:text-amber-400',
    note: 'Waiting for an admin to review it.', points: item.src === 'question' ? 'Joins the question bank once approved' : '+10 pts once approved',
  }
  if (item.status === 'rejected') return {
    key: 'rejected', Icon: XCircle, label: 'Rejected',
    box: 'border-red-500/30 bg-red-500/10', word: 'text-red-600',
    note: 'This one was not approved. The timeline below shows what happened.', points: item.src === 'question' ? 'Not published' : 'No points earned',
  }
  if (item.status === 'revoked') return {
    key: 'revoked', Icon: Ban, label: 'Removed',
    box: 'border-border bg-muted/60', word: 'text-muted-foreground',
    note: 'This contribution was removed after review.', points: 'No points earned',
  }
  if (item.isPublic === false) return {
    key: 'private', Icon: Lock, label: 'Private',
    box: 'border-border bg-muted/60', word: 'text-muted-foreground',
    note: 'Only you can see this one — it is not published.', points: 'Private contributions don’t earn points',
  }
  return {
    key: 'live', Icon: CheckCircle2, label: 'Live',
    box: 'border-emerald-500/30 bg-emerald-500/10', word: 'text-emerald-600',
    note: item.src === 'question' ? 'Now in the course question bank.' : 'Published in the course bank.', points: item.src === 'question' ? 'In the question bank' : '+10 pts earned',
  }
}

export default function ContributionHistoryPage() {
  const router = useRouter()
  const params = useParams()
  const id = params?.id || ''
  const [item, setItem] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const u = getUser()
    if (!u?.token) {
      router.replace(`/auth?next=${encodeURIComponent(`/contributors/history/${id}`)}`)
      return
    }
    const kind = new URLSearchParams(window.location.search).get('kind') === 'question' ? '?kind=question' : ''
    fetch(`/api/contributors/history/${encodeURIComponent(id)}${kind}`, {
      headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json' },
    })
      .then(async r => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || `Failed (${r.status})`)
        setItem(d.item)
      })
      .catch(e => setError(e.message === 'Not found' ? "We couldn't find this contribution. It may have been removed." : e.message))
      .finally(() => setLoading(false))
  }, [router, id])

  const outer = 'mx-auto min-h-dvh w-full max-w-2xl px-3 pb-24 pt-5 sm:px-4 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8'
  const backRow = (
    <div className="flex items-center gap-2">
      <Link href="/contributors" aria-label="Back to contributors" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
        <ArrowLeft className="size-4" />
      </Link>
      <p className="text-sm font-bold">Contribution history</p>
    </div>
  )

  if (loading) {
    return (
      <div className={outer} role="status" aria-label="Loading contribution">
        <span className="sr-only">Loading…</span>
        <div className="page-enter mx-auto w-full max-w-2xl" aria-hidden="true">
          {backRow}
          <div className="mt-6 space-y-3">
            <div className="h-28 animate-pulse rounded-3xl bg-muted" />
            <div className="h-44 animate-pulse rounded-3xl bg-muted" />
            <div className="h-36 animate-pulse rounded-3xl bg-muted" />
          </div>
        </div>
      </div>
    )
  }

  if (!item) {
    return (
      <div className={outer}>
        <div className="page-enter mx-auto w-full max-w-2xl">
          {backRow}
          <p className="mt-8 rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">{error || "We couldn't find this contribution."}</p>
        </div>
      </div>
    )
  }

  const { Icon: KindIcon, tint, label: kindLabel } = kindIcon(item.itemKind)
  const st = stateMeta(item)
  const StateIcon = st.Icon
  const color = colorFor(item.courseCode || '')
  const solid = `color-mix(in srgb, ${color} 86%, black)`

  const timeline = [
    ...(item.versions || []).map(v => ({ at: v.at, note: v.note || `Version ${v.v} submitted`, by: v.by })),
    ...(item.reviewedAt ? [{ at: item.reviewedAt, note: item.status === 'approved' || st.key === 'live' ? 'Approved and published' : item.status === 'rejected' ? 'Reviewed — not approved' : 'Reviewed', by: item.reviewedBy || '' }] : []),
  ].filter(t => t.at || t.note).sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0))

  const size = fmtSize(item.size)
  const optionEntries = item.src === 'question' ? Object.entries(item.options || {}) : []
  const isCorrect = (letter, text) => {
    const ca = item.correctAnswer
    if (Array.isArray(ca)) return ca.some(c => String(c).toLowerCase() === letter.toLowerCase() || String(c) === text)
    if (ca && typeof ca === 'object') return String(ca[letter] ?? ca[letter.toUpperCase()] ?? '').toLowerCase() === 'true'
    if (ca == null) return false
    return String(ca).toLowerCase() === letter.toLowerCase() || String(ca) === text
  }
  const qTypeLabel = { sba: 'Past question · MCQ', fib: 'Past question · Fill in the blank', tf: 'Past question · True/False', multi: 'Past question · Multiple answer', essay: 'Past question · Essay', saq: 'Past question · Short answer' }[item.questionType] || 'Past question'
  const details = [
    ['Course', item.courseCode || '—'],
    ['Topic', item.topic || '—'],
    ['Type', item.src === 'question' ? qTypeLabel : kindLabel],
    ['Visibility', item.src === 'question' ? (st.key === 'live' ? 'Question bank' : 'Not published') : (item.isPublic ? 'Public' : 'Private')],
    ['Submitted', fmtDate(item.createdAt)],
    ...(item.updatedAt && item.updatedAt !== item.createdAt ? [['Last updated', fmtDate(item.updatedAt)]] : []),
    ...(size ? [['File size', size]] : []),
    ...(item.mime ? [['Format', item.mime]] : []),
  ]

  return (
    <div className={outer}>
      <div className="page-enter mx-auto w-full max-w-2xl">
        {backRow}

        {/* Title */}
        <div className="mt-6 flex items-start gap-3">
          <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${tint}`}><KindIcon className="size-6" /></span>
          <div className="min-w-0">
            <h1 title={item.title} className={item.src === 'question' ? 'break-words text-[17px] font-extrabold leading-relaxed tracking-tight' : 'line-clamp-2 break-words text-lg font-extrabold leading-snug tracking-tight sm:text-xl'}>{item.title}</h1>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {[item.courseCode || 'No course', item.topic, kindLabel, fmtDate(item.createdAt)].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        {/^https?:\/\//.test(item.thumb || '') && (
          <img src={item.thumb} alt="" className="mt-5 aspect-video w-full rounded-3xl border object-cover" />
        )}

        {/* State banner */}
        <section className={`mt-5 rounded-3xl border p-5 ${st.box}`}>
          <p className="flex items-center gap-2 text-base font-extrabold">
            <StateIcon className={`size-5 ${st.word}`} /> <span className={st.word}>{st.label}</span>
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{st.note}</p>
          {item.status === 'rejected' && item.reviewNote && (
            <p className="mt-2 text-sm leading-relaxed"><span className="font-bold text-red-600">Reviewer reason:</span> {item.reviewNote}</p>
          )}
          <p className="mt-2 inline-block rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-400">{st.points}</p>
        </section>

        {item.src === 'question' && /^https?:\/\//.test(item.imageUrl || '') && (
          <img src={item.imageUrl} alt="" className="mt-5 max-h-80 w-full rounded-3xl border object-contain" />
        )}

        {item.src === 'question' && (!!optionEntries.length || !!item.blankAnswers?.length) && (
          <section className="mt-5 rounded-3xl border bg-card p-4">
            <h2 className="text-sm font-extrabold">Options &amp; answer</h2>
            {!!optionEntries.length && (
              <div className="mt-3 space-y-2">
                {optionEntries.map(([letter, text]) => {
                  const correct = isCorrect(letter, text)
                  return (
                    <div key={letter} style={correct ? { borderColor: solid, background: `color-mix(in srgb, ${color} 9%, transparent)` } : undefined}
                      className={'flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 ' + (correct ? '' : 'border-border bg-background')}>
                      <span style={correct ? { background: solid, color: onColor(color) } : undefined}
                        className={'flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ' + (correct ? '' : 'bg-muted text-muted-foreground')}>
                        {String(letter).toUpperCase()}
                      </span>
                      <span className="min-w-0 text-sm font-medium">{text}</span>
                      {correct && <CheckCircle2 className="ml-auto size-4 shrink-0 text-emerald-600" />}
                    </div>
                  )
                })}
              </div>
            )}
            {!!item.blankAnswers?.length && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {item.blankAnswers.map((b, i) => (
                  <span key={i} className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-extrabold text-emerald-600">{i === 0 ? 'Answer: ' : ''}{b}</span>
                ))}
              </div>
            )}
            {!!item.explanation && (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground"><span className="font-bold text-foreground">Explanation:</span> {item.explanation}</p>
            )}
          </section>
        )}

        {/^https?:\/\//.test(item.url || '') && (
          <a href={item.url} target="_blank" rel="noopener noreferrer" style={{ background: solid, color: onColor(color) }}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-[15px] font-bold shadow-sm transition-all hover:opacity-90 active:scale-[0.99]">
            {item.itemKind === 'video' ? 'Watch video' : item.itemKind === 'audio' ? 'Listen to audio' : 'Open material'} <ExternalLink className="size-4" />
          </a>
        )}

        {!!item.description && (
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
        )}

        {/* Details */}
        <section className="mt-5 divide-y divide-border rounded-3xl border bg-card">
          {details.map(([k, v]) => (
            <div key={k} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-28 shrink-0 text-xs font-bold text-muted-foreground">{k}</span>
              <span className="min-w-0 truncate text-sm font-semibold" title={String(v)}>{v}</span>
            </div>
          ))}
        </section>

        {!!item.changeNote && (
          <section className="mt-4 rounded-3xl border bg-card p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Your note</p>
            <p className="mt-1 text-sm leading-relaxed">{item.changeNote}</p>
          </section>
        )}

        {/* Timeline */}
        {!!timeline.length && (
          <section className="mt-4 rounded-3xl border bg-card p-4">
            <h2 className="text-sm font-extrabold">History</h2>
            <ol className="mt-3 space-y-3">
              {timeline.map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-1.5 flex flex-col items-center">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
                    {i < timeline.length - 1 && <span className="mt-1 w-px flex-1 bg-border" />}
                  </span>
                  <span className="min-w-0 pb-1">
                    <span className="block text-sm font-semibold leading-snug">{t.note}</span>
                    <span className="block text-[11px] text-muted-foreground">{fmtDate(t.at)}{t.by ? ` · ${t.by}` : ''}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {!!item.references?.length && (
          <section className="mt-4 rounded-3xl border bg-card p-4">
            <h2 className="text-sm font-extrabold">References</h2>
            <ul className="mt-2 space-y-1.5">
              {item.references.map((r, i) => (
                <li key={i}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 truncate text-sm font-semibold text-primary hover:underline">
                    <ExternalLink className="size-3.5 shrink-0" /> <span className="truncate">{r.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
