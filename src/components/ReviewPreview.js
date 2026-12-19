'use client'

import { FileText, HelpCircle, Music, PlayCircle, Image as ImageIcon, Mic, ExternalLink } from 'lucide-react'

export const KIND_ICON = {
  video: PlayCircle, audio: Music, pdf: FileText, image: ImageIcon,
  notes: FileText, file: FileText, link: ExternalLink, viva: Mic, osce: FileText,
  sba: HelpCircle, mtf: HelpCircle, tf: HelpCircle, multi: HelpCircle,
  fib: HelpCircle, match: HelpCircle, assertion: HelpCircle,
  case: FileText, saq: FileText, essay: FileText, meq: FileText,
  spotter: ImageIcon, quiz: HelpCircle, suggestion: FileText,
}

export function timeAgo(iso) {
  if (!iso) return ''
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

export function Preview({ item }) {
  const p = item.preview || {}
  if (item.collection === 'questions') {
    return (
      <div className="space-y-1.5 text-sm">
        <p className="font-medium leading-relaxed">{p.question}</p>
        {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="max-h-64 w-full rounded-lg object-contain" />}
        {p.options && (
          <div className="space-y-1">
            {Object.entries(p.options).map(([k, v]) => {
              const correct = Array.isArray(p.correctAnswer) ? p.correctAnswer.map(String) : p.correctAnswer && typeof p.correctAnswer === 'object' ? Object.keys(p.correctAnswer).filter(key => String(p.correctAnswer[key]) === 'true') : [String(p.correctAnswer ?? '')]
              const isC = correct.map(c => c.toLowerCase()).includes(k.toLowerCase());
              return (
                <div key={k} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-[13px] ${isC ? 'bg-green-500/10 text-green-700 dark:text-green-400' : 'bg-muted/60'}`}>
                  <span className="font-black">{k}.</span><span className="flex-1">{v}</span>{isC && <span>✓</span>}
                </div>
              );
            })}
          </div>
        )}
        {p.blankAnswers && <p className="text-xs text-muted-foreground">Accepts: {p.blankAnswers.join(' · ')}</p>}
        {p.pairs && <p className="text-xs text-muted-foreground">{p.pairs.length} pairs: {p.pairs.slice(0, 3).map(x => `${String(x.stem || '').slice(0, 24)}→${x.answer}`).join(' · ')}{p.pairs.length > 3 ? '…' : ''}</p>}
        {p.explanation && <p className="text-xs text-muted-foreground"><strong>Why: </strong>{p.explanation}</p>}
        {p.audioUrl && <a href={p.audioUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary">Open audio ↗</a>}
      </div>
    )
  }
  if (item.collection === 'readings') {
    return <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{p.snippet || p.content || '(empty)'}</p>
  }
  if (item.collection === 'suggestions') {
    return (
      <div className="space-y-2">
        <p className="rounded-xl bg-muted/40 px-3 py-2 text-xs"><span className="font-bold">Why: </span>{p.note || '—'}</p>
        {!!p.references?.length && (
          <div className="flex flex-wrap gap-1">
            {p.references.map((r, i) => (
              <a key={i} href={r.url} target="_blank" rel="noreferrer" className="max-w-full truncate rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-primary">↗ {r.label || r.url}</a>
            ))}
          </div>
        )}
        {(p.diffs || []).map((d, i) => (
          <div key={i} className="overflow-hidden rounded-xl border text-xs">
            <p className="bg-muted/60 px-2.5 py-1 font-black uppercase tracking-wide text-[10px] text-muted-foreground">{d.key}</p>
            <p className="px-2.5 py-1.5 text-muted-foreground line-through decoration-red-300">{d.from || '(empty)'}</p>
            <p className="border-t bg-green-500/5 px-2.5 py-1.5 font-medium text-green-700 dark:text-green-400">{d.to || '(empty)'}</p>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="flex items-center gap-3">
      {p.url && (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(p.url) ? (
        <img src={p.url} alt="" loading="lazy" className="size-14 shrink-0 rounded-lg object-cover" />
      ) : null)}
      <div className="min-w-0 text-sm">
        <p className="truncate font-semibold">{p.fileName || item.title}</p>
        <p className="truncate text-xs text-muted-foreground">{[p.itemKind, p.mime, p.size ? `${Math.round(p.size / 1024)} KB` : null].filter(Boolean).join(' · ')}</p>
        {p.description && <p className="mt-0.5 text-xs text-muted-foreground">{p.description}</p>}
        {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary">Open file ↗</a>}
      </div>
    </div>
  )
}

export function StatusBadge({ status, live }) {
  if (live) return <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-green-600">live</span>
  const map = {
    pending: 'bg-amber-500/15 text-amber-600',
    approved: 'bg-green-500/15 text-green-600',
    rejected: 'bg-red-500/15 text-red-600',
    revoked: 'bg-muted text-muted-foreground',
    declined: 'bg-red-500/15 text-red-600',
  }
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${map[status] || 'bg-muted text-muted-foreground'}`}>{status}</span>
}

// Where the actual submitted content lives (course pages / the file itself).
export function contentHref(item) {
  const slug = String(item.courseCode || '').toLowerCase().replace(/\s+/g, '')
  if (item.collection === 'questions' && slug) return `/courses/${slug}/quiz`
  // Readings (books/notes) open in the reader — never the theory examination.
  if (item.collection === 'readings' && slug) return item.id ? `/${slug}?reading=${item.id}` : `/${slug}`
  if (item.collection === 'videos' && slug) return `/courses/${slug}`
  if (item.preview?.url) return item.preview.url
  return null
}
