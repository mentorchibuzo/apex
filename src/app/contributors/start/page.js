'use client'

// Focused task execution page: one claimed contributor task, one job.
// Instead of landing in the general course validation list, the student
// sees a single clear surface per media type — video preview + link,
// audio upload/link + player, PDF upload/link, the note editor, or a
// compact question form — then submits straight into the review pipeline
// and is returned to /contributors with the claim marked submitted.

import { useState, useEffect, useMemo, useRef, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, FileText, FolderOpen, Headphones,
  Link2, Loader2, NotebookPen, PlayCircle, Upload,
} from 'lucide-react'
import { FolderBrowseInline } from '@/components/AttachPickers'
import { getUser, getToken, setUser } from '@/lib/auth'
import { colorFor } from '@/lib/plan-colors'
import { uploadFile } from '@/lib/uploads'
import { ytThumb } from '@/lib/youtube'
import RichTextEditor from '@/components/RichTextEditor'

const META = {
  video_resources: { icon: PlayCircle, headline: 'Add a video', sub: 'Paste a YouTube link — the preview updates instantly. One focused video for this topic is enough.' },
  audio_resources: { icon: Headphones, headline: 'Add audio', sub: 'Paste an audio link or upload a file. Short chapter audio works best.' },
  missing_resources: { icon: FileText, headline: 'Upload material', sub: 'Paste a PDF link or upload a file for this topic.' },
  topic_completion: { icon: NotebookPen, headline: 'Write the notes', sub: 'Open the editor, write the note, done — it joins the course bank after review.' },
  past_questions: { icon: ClipboardList, headline: 'Add a past question', sub: 'Write one exam-style question with options and the correct answer.' },
  verification: { icon: CheckCircle2, headline: 'Verify materials', sub: 'Check the course materials and confirm what is accurate.' },
}

// Pre-form instruction screens for media tasks: teach the flow first
// (host it elsewhere → copy the link → paste it here), then reveal the
// form. Notes and questions skip straight to writing.
const INTRO_STEPS = {
  video_resources: [
    { icon: Upload, title: 'Upload to YouTube first', body: 'Videos are too big to store in Apex — YouTube hosts them free, and students already watch there.', points: ['Go to youtube.com and sign in', 'Tap Create (+) → Upload video', 'Wait for processing to finish'] },
    { icon: Link2, title: 'Copy the video link', body: 'Open your uploaded video and copy its address. It looks like youtube.com/watch?v=…', points: [] },
    { icon: CheckCircle2, title: 'Paste it on the next screen', body: 'We preview it instantly so you can confirm it is the right video before submitting for review.', points: [] },
  ],
  audio_resources: [
    { icon: Headphones, title: 'Get your audio ready', body: 'Record it, or find the audio file. Small files upload right here; big ones — paste a link instead (e.g. Google Drive).', points: [] },
    { icon: FolderOpen, title: '…or choose from My Files', body: 'Already in your Apex folders? Pick it from there — no need to upload twice.', points: [] },
    { icon: CheckCircle2, title: 'Preview, then submit', body: 'Play it back, give it a clear title, and submit for review.', points: [] },
  ],
  missing_resources: [
    { icon: FileText, title: 'Add your PDF', body: 'Lecture notes, a textbook chapter or a past-question PDF — paste a link, upload the file, or pick it from My Files.', points: [] },
    { icon: FolderOpen, title: '…or choose from My Files', body: 'Already uploaded it to your Apex folders? Pick it from there instead of uploading again.', points: [] },
    { icon: CheckCircle2, title: 'Title it clearly', body: 'A clear title helps students find it fast after review.', points: [] },
  ],
}

function ytIdOf(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([\w-]{11})/)
  return m ? m[1] : null
}

function authHeaders() {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}` } : {}
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(opts.headers || {}) },
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
  return d
}

const labelCls = 'mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground'
const inputCls = 'w-full rounded-full border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const areaCls = 'w-full resize-none rounded-2xl border border-transparent bg-muted/70 px-4 py-3 text-sm font-medium outline-none transition-all placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:bg-card'
const btnCls = 'mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-60'

export default function StartTaskPage() {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center pb-24"><p className="text-sm text-muted-foreground">Opening your task…</p></div>}>
      <StartInner />
    </Suspense>
  )
}

function StartInner() {
  const router = useRouter()
  const params = useSearchParams()
  const type = params.get('type') || 'missing_resources'
  const course = params.get('course') || ''
  const topic = params.get('topic') || ''
  const topicShort = params.get('topicShort') || topic
  const points = params.get('points') || ''

  const [user, setUserState] = useState(null)
  const [ready, setReady] = useState(false)
  const [applyBusy, setApplyBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fileBusy, setFileBusy] = useState(false)
  const [error, setError] = useState('')

  // Media fields
  const [linkUrl, setLinkUrl] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [mime, setMime] = useState(null)
  const [thumb, setThumb] = useState(null)
  const [showPicker, setShowPicker] = useState(false)
  const [introIdx, setIntroIdx] = useState(0)
  const [introDone, setIntroDone] = useState(false)
  const titleTouched = useRef(false)
  const lastMetaFor = useRef('')

  // Notes fields
  const [noteTitle, setNoteTitle] = useState(topic ? `Notes: ${topicShort}` : '')
  const [html, setHtml] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)

  // Question fields
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correctIdx, setCorrectIdx] = useState(0)
  const [explanation, setExplanation] = useState('')

  useEffect(() => {
    const u = getUser()
    setUserState(u)
    setReady(true)
    if (!u?.token) {
      router.replace(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)
    }
  }, [router])

  const allowed = !!user && (!!user.admin || ['editor', 'official', 'admin'].includes(user.role || ''))

  async function apply() {
    if (applyBusy) return
    setApplyBusy(true)
    setError('')
    try {
      const res = await fetch('/api/contributors/apply', { method: 'POST', headers: authHeaders() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Failed (${res.status})`)
      const fresh = { ...user, role: d.role || 'editor' }
      setUser(fresh)
      setUserState(fresh)
    } catch (e) {
      setError(e.message)
    } finally {
      setApplyBusy(false)
    }
  }

  const ytId = useMemo(() => ytIdOf(linkUrl), [linkUrl])

  // YouTube metadata: auto-fill the title (until the student edits it).
  useEffect(() => {
    if (type !== 'video_resources' || !ytId || lastMetaFor.current === linkUrl) return
    lastMetaFor.current = linkUrl
    const t = setTimeout(() => {
      fetch(`/api/youtube-meta?url=${encodeURIComponent(linkUrl)}`)
        .then(r => r.json().catch(() => ({})))
        .then(d => {
          if (d.playlist) { setError('That is a playlist — paste a single video link here.'); return }
          if (d.thumb) setThumb(d.thumb)
          if (d.title && !titleTouched.current) setTitle(d.title)
        })
        .catch(() => {})
    }, 500)
    return () => clearTimeout(t)
  }, [linkUrl, ytId, type])

  async function onFile(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setFileBusy(true)
    setError('')
    try {
      const up = await uploadFile(f, { folder: 'gss-quiz/scopes', getToken })
      if (!up?.url) throw new Error(up?.error || 'Upload failed')
      setLinkUrl(up.url)
      setMime(f.type || null)
      if (!titleTouched.current) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '))
    } catch (err) {
      setError(err.message)
    } finally {
      setFileBusy(false)
    }
  }

  function pickFromFolder(item) {
    if (!item?.url && !item?.href) return
    setLinkUrl(item.url || item.href)
    if (item.thumb) setThumb(item.thumb)
    if (item.name && !titleTouched.current) setTitle(item.name)
    setShowPicker(false)
    setError('')
  }

  function nextIntro() {
    const steps = INTRO_STEPS[type] || []
    if (introIdx < steps.length - 1) setIntroIdx(introIdx + 1)
    else setIntroDone(true)
  }

  async function finish() {
    try {
      await api('/api/contributors/claim', {
        method: 'POST',
        body: JSON.stringify({ taskKey: `${type}:${course}:${topic}`, courseCode: course, type, action: 'submitted' }),
      })
    } catch {}
    router.replace('/contributors')
  }

  async function addPointer(body) {
    try { await api('/api/library', { method: 'POST', body: JSON.stringify(body) }) } catch {}
  }

  async function submitMedia(e) {
    e.preventDefault()
    if (busy) return
    const url = linkUrl.trim()
    const cleanTitle = title.trim()
    if (!/^https?:\/\//.test(url)) { setError('Add the link first — paste a URL or upload a file.'); return }
    if (!cleanTitle) { setError('Give it a title.'); return }
    setBusy(true)
    setError('')
    try {
      const kind = type === 'video_resources' ? 'video' : type === 'audio_resources' ? 'audio' : 'pdf'
      const d = await api('/api/contribute/items', {
        method: 'POST',
        body: JSON.stringify({
          title: cleanTitle, fileName: cleanTitle, url, mime,
          thumb: kind === 'video' ? (thumb || ytThumb(url) || null) : null,
          itemKind: kind, courseCode: course || null, topic: topic || null,
          isPublic: true, description: description.trim() || undefined,
        }),
      })
      await addPointer({ kind: 'ref', name: cleanTitle, itemKind: kind, href: url, url, courseCode: course || null, topic: topic || null, materialId: d.id || null, subtitle: 'From contributions' })
      await finish()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  async function submitNotes(e) {
    e.preventDefault()
    if (busy) return
    const cleanTitle = noteTitle.trim()
    if (!cleanTitle) { setError('Give the note a title.'); return }
    if (!html.replace(/<[^>]+>/g, '').trim()) { setError('Write something first.'); return }
    setBusy(true)
    setError('')
    try {
      await api('/api/contribute/readings', {
        method: 'POST',
        body: JSON.stringify({ title: cleanTitle, courseCode: course || null, content: html, topic: topic || null }),
      })
      const slug = course.toLowerCase().replace(/\s+/g, '')
      await addPointer({ kind: 'ref', name: cleanTitle, itemKind: 'notes', href: slug ? `/courses/${slug}/theory` : null, courseCode: course || null, topic: topic || null, subtitle: 'From contributions' })
      await finish()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  async function submitQuestion(e) {
    e.preventDefault()
    if (busy) return
    const q = question.trim()
    if (q.length < 10) { setError('Write the question first.'); return }
    const filled = options.map(o => o.trim())
    if (filled.some(o => !o)) { setError('Fill every option.'); return }
    setBusy(true)
    setError('')
    try {
      const letters = ['a', 'b', 'c', 'd']
      const obj = {}
      filled.forEach((t, i) => { obj[letters[i]] = t })
      await api('/api/contribute/questions', {
        method: 'POST',
        body: JSON.stringify({
          questionType: 'sba', courseCode: course || null, section: topic || undefined,
          question: q, options: obj, correctAnswer: letters[correctIdx],
          explanation: explanation.trim(),
        }),
      })
      const slug = course.toLowerCase().replace(/\s+/g, '')
      await addPointer({ kind: 'ref', name: `${course} Quiz`, itemKind: 'quiz', href: slug ? `/courses/${slug}/quiz` : null, courseCode: course || null, subtitle: 'From contributions' })
      await finish()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  if (!ready) return <div className="flex min-h-dvh items-center justify-center pb-24"><p className="text-sm text-muted-foreground">Opening your task…</p></div>
  if (!user) return null

  const meta = META[type] || META.missing_resources
  const Icon = meta.icon
  const color = colorFor(course)
  const headline = topicShort ? `${meta.headline} for “${topicShort}”` : `${meta.headline} · ${course}`
  const isVideo = type === 'video_resources'
  const isAudio = type === 'audio_resources'
  const isPdf = type === 'missing_resources'
  const isNotes = type === 'topic_completion'
  const isQuestions = type === 'past_questions'
  const introStep = (INTRO_STEPS[type] || [])[introIdx] || null
  const IntroIcon = introStep?.icon || PlayCircle
  const showIntro = !introDone && !!introStep

  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-24 pt-5 sm:pl-28 sm:pr-6 lg:max-w-none lg:pl-32 lg:pr-8">
      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-center gap-2">
          <Link href="/contributors" aria-label="Back to contributors" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted">
            <ArrowLeft className="size-4" />
          </Link>
          <p className="text-sm font-bold">Your task</p>
          {!!points && <span className="ml-auto rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-600">+{points} pts</span>}
        </div>

        {!allowed ? (
          <section className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5">
            <div className="min-w-0 flex-1">
              <p className="text-base font-extrabold">Apply as a contributor first</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Applications are auto-accepted for now — one tap unlocks editor access, then you can submit right here.
              </p>
            </div>
            <button onClick={apply} disabled={applyBusy}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60">
              {applyBusy ? <Loader2 className="size-4 animate-spin" /> : <>Apply to contribute <ArrowRight className="size-4" /></>}
            </button>
            {!!error && <p className="w-full text-xs font-semibold text-red-500">{error}</p>}
          </section>
        ) : type === 'verification' ? (
          <section className="mt-6 rounded-3xl p-6 text-white sm:p-8" style={{ background: `linear-gradient(135deg, ${color}, ${color}CC)` }}>
            <span className="flex size-12 items-center justify-center rounded-2xl bg-white/20"><Icon className="size-6" /></span>
            <h1 className="mt-4 text-xl font-extrabold sm:text-2xl">{headline}</h1>
            <p className="mt-1 max-w-md text-sm text-white/75">{meta.sub}</p>
            <Link href={`/${course.toLowerCase().replace(/\s+/g, '')}`} className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-foreground transition-transform active:scale-[0.98]">
              Open {course} materials <ArrowRight className="size-4" />
            </Link>
          </section>
        ) : showIntro ? (
          <div key={introIdx} className="mx-auto mt-8 flex w-full max-w-sm flex-col items-center text-center [animation:tab-rise_.35s_ease-out_both]">
            <span className="flex size-16 items-center justify-center rounded-3xl text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${color}, ${color}CC)` }}>
              <IntroIcon className="size-8" />
            </span>
            <h1 className="mt-5 text-xl font-extrabold tracking-tight">{introStep.title}</h1>
            <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-muted-foreground">{introStep.body}</p>
            {introStep.points?.length > 0 && (
              <ul className="mt-4 w-full space-y-2 text-left">
                {introStep.points.map((pt, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[13px] text-muted-foreground">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-extrabold text-foreground">{i + 1}</span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6 flex gap-1.5">
              {(INTRO_STEPS[type] || []).map((_, i) => (
                <span key={i} className={'h-1.5 rounded-full transition-all ' + (i === introIdx ? 'w-6 bg-primary' : 'w-1.5 bg-muted')} />
              ))}
            </div>
            <button onClick={nextIntro} className={btnCls + ' mt-5 max-w-xs'}>
              {introIdx === (INTRO_STEPS[type] || []).length - 1 ? <>Got it — continue <ArrowRight className="size-[18px]" /></> : <>Next <ArrowRight className="size-[18px]" /></>}
            </button>
            <button onClick={() => setIntroDone(true)} className="mt-3 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
              Skip instructions
            </button>
          </div>
        ) : (
          <>
            <p className="mt-6 hidden text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground sm:block">{course}{topicShort && !isVideo ? ` · ${topicShort}` : ''}</p>
            <h1 className="mt-3 text-lg font-extrabold tracking-tight sm:mt-1 sm:text-2xl">{headline}</h1>
            <p className="mt-1 hidden max-w-md text-sm text-muted-foreground sm:block">{meta.sub}</p>

            {isVideo && (
              <div className="mx-auto mt-5 aspect-video w-full max-w-md overflow-hidden rounded-3xl bg-black">
                {ytId ? (
                  <iframe key={ytId} src={`https://www.youtube-nocookie.com/embed/${ytId}`} title="Video preview" className="size-full" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen />
                ) : (
                  <div className="flex size-full flex-col items-center justify-center gap-2 text-white/60">
                    <PlayCircle className="size-16" strokeWidth={1.2} />
                    <p className="px-6 text-center text-sm">Your video preview will appear here</p>
                  </div>
                )}
              </div>
            )}

            {!isVideo && !isNotes && !isQuestions && (
              <div className="mt-5 rounded-3xl p-6 text-white sm:p-8" style={{ background: `linear-gradient(135deg, ${color}, ${color}CC)` }}>
                <span className="flex size-12 items-center justify-center rounded-2xl bg-white/20"><Icon className="size-6" /></span>
                {isAudio && linkUrl && /^https?:\/\//.test(linkUrl) && (
                  <audio src={linkUrl} controls preload="metadata" className="mt-4 w-full" />
                )}
                {isPdf && (
                  <p className="mt-3 max-w-md text-sm text-white/75">Students will read this on the {course} course page under PDFs.</p>
                )}
              </div>
            )}

            {(isVideo || isAudio || isPdf) && (
              <form onSubmit={submitMedia} className="mt-6 space-y-4">
                <div>
                  <label className={labelCls}>{isVideo ? 'Video link' : isAudio ? 'Audio link' : 'PDF link'}</label>
                  <div className="flex gap-2">
                    <input value={linkUrl} onChange={e => setLinkUrl(e.target.value)} inputMode="url"
                      placeholder={isVideo ? 'Paste a YouTube link…' : isAudio ? 'Paste an audio URL…' : 'Paste a PDF URL…'}
                      className={inputCls + ' min-w-0 flex-1'} />
                    {!isVideo && (
                      <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition-colors hover:bg-muted">
                        {fileBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                        Upload
                        <input type="file" className="hidden" disabled={fileBusy}
                          accept={isAudio ? 'audio/*,.mp3,.wav,.m4a,.ogg' : '.pdf,application/pdf'}
                          onChange={onFile} />
                      </label>
                    )}
                  </div>
                  <button type="button" onClick={() => setShowPicker(s => !s)}
                    className="mt-2.5 flex items-center gap-1.5 text-xs font-extrabold text-primary transition-opacity hover:opacity-80">
                    <FolderOpen className="size-3.5" /> {showPicker ? 'Hide my files' : 'Choose from My Files instead'}
                  </button>
                  {showPicker && (
                    <div className="mt-3">
                      <FolderBrowseInline kind={isVideo ? 'video' : isAudio ? 'audio' : 'pdf'} onPick={pickFromFolder} />
                    </div>
                  )}
                  {isAudio && linkUrl && /^https?:\/\//.test(linkUrl) && (
                    <audio src={linkUrl} controls preload="metadata" className="mt-3 w-full" />
                  )}
                </div>
                <div>
                  <label className={labelCls}>Title</label>
                  <input value={title} onChange={e => { setTitle(e.target.value); titleTouched.current = true }}
                    placeholder={isVideo ? 'e.g. Loops explained in 10 minutes' : 'Give it a clear title'} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Description <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                  <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3}
                    placeholder="One or two lines on what this covers…" className={areaCls} />
                </div>
                {!!error && <p className="text-xs font-semibold text-red-500">{error}</p>}
                <button type="submit" disabled={busy || fileBusy || !linkUrl.trim() || !title.trim()} className={btnCls}>
                  {busy ? <Loader2 className="size-[18px] animate-spin" /> : <>Submit for review <ArrowRight className="size-[18px]" /></>}
                </button>
              </form>
            )}

            {isNotes && (
              <form onSubmit={submitNotes} className="mt-6 space-y-4">
                <div>
                  <label className={labelCls}>Title</label>
                  <input value={noteTitle} onChange={e => setNoteTitle(e.target.value)} placeholder="Note title" className={inputCls} />
                </div>
                {editorOpen ? (
                  <RichTextEditor tall toolbar="bottom" value={html} onChange={setHtml} placeholder="Write the note…" />
                ) : (
                  <button type="button" onClick={() => setEditorOpen(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-full border border-dashed py-4 text-sm font-extrabold text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
                    <NotebookPen className="size-4" /> Open the editor
                  </button>
                )}
                {!!error && <p className="text-xs font-semibold text-red-500">{error}</p>}
                <button type="submit" disabled={busy || !noteTitle.trim() || !html.replace(/<[^>]+>/g, '').trim()} className={btnCls}>
                  {busy ? <Loader2 className="size-[18px] animate-spin" /> : <>Submit note <ArrowRight className="size-[18px]" /></>}
                </button>
              </form>
            )}

            {isQuestions && (
              <form onSubmit={submitQuestion} className="mt-6 space-y-4">
                <div>
                  <label className={labelCls}>Question</label>
                  <textarea value={question} onChange={e => setQuestion(e.target.value)} rows={3} autoFocus
                    placeholder="Write the exam-style question…" className={areaCls} />
                </div>
                <div className="space-y-2">
                  <label className={labelCls}>Options — tap the correct one</label>
                  {options.map((opt, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <button type="button" onClick={() => setCorrectIdx(i)} aria-label={`Mark option ${'ABCD'[i]} correct`}
                        className={'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-colors ' + (correctIdx === i ? 'bg-primary text-primary-foreground' : 'border text-muted-foreground hover:bg-muted')}>
                        {'ABCD'[i]}
                      </button>
                      <input value={opt} onChange={e => setOptions(prev => prev.map((o, j) => (j === i ? e.target.value : o)))}
                        placeholder={`Option ${'ABCD'[i]}`} className={inputCls + ' min-w-0 flex-1'} />
                    </div>
                  ))}
                </div>
                <div>
                  <label className={labelCls}>Explanation <span className="font-semibold normal-case text-muted-foreground/70">(optional)</span></label>
                  <textarea value={explanation} onChange={e => setExplanation(e.target.value)} rows={2}
                    placeholder="Why the answer is correct…" className={areaCls} />
                </div>
                {!!error && <p className="text-xs font-semibold text-red-500">{error}</p>}
                <button type="submit" disabled={busy || question.trim().length < 10 || options.some(o => !o.trim())} className={btnCls}>
                  {busy ? <Loader2 className="size-[18px] animate-spin" /> : <>Submit question <ArrowRight className="size-[18px]" /></>}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}
