'use client'

import { useState, useEffect, useMemo, useRef, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Search, SearchX, LibraryBig, BookOpen, NotebookPen, PlayCircle, Headphones, Play, Music, SlidersHorizontal, X, Check, ChevronRight, Folder } from 'lucide-react'
import { fetchJson, TTL } from '@/lib/fetch-json'
import { getUser, refreshStoredUser } from '@/lib/auth'
import { trackSearch } from '@/lib/telemetry'
import { myScope, inScopeOrAsked, queryCourseToken } from '@/lib/scope'
import SaveToFolder from '@/components/SaveToFolder'
import BookGrid, { NoteRow } from '@/components/BookGrid'
import ShareButton, { bookSharePath, sharePathFor } from '@/components/ShareLink'
import MaterialFeedback, { feedbackTargetFor } from '@/components/MaterialFeedback'
import VideoModal from '@/components/VideoModal'

// Perlego-style unified tabs. Books = compiled books + PDFs (covers);
// notes are separate study notes (rows) — not books.
const TABS = [
  { id: '', label: 'All' },
  { id: 'books', label: 'Books' },
  { id: 'notes', label: 'Notes' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'folders', label: 'Folders' },
]

function ytId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([\w-]{11})/)
  return m ? m[1] : null
}

function savePayload(item, fallbackKind) {
  return {
    name: item.title, itemKind: item.kind || fallbackKind,
    refId: String(item.id || '').replace(/^(v|a|p|t|r|m|q)-/, ''),
    href: item.href || item.url || null, url: item.url || null,
    courseCode: item.courseCode || null, subtitle: item.subtitle || null,
  }
}

function uploaderOf(item) {
  const m = String(item.subtitle || '').match(/by\s+(.+)$/)
  return m ? m[1].trim() : 'Study bank'
}

function Shelf({ title, Icon, children, onSeeAll, expanded, count }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-1.5 px-1">
        <h2 className="flex flex-1 items-center gap-1.5 text-sm font-semibold">
          <Icon className="size-4 text-muted-foreground" /> {title}
        </h2>
        {count > 0 && onSeeAll && (
          <button onClick={onSeeAll} className="shrink-0 px-1 text-xs font-semibold text-primary">
            {expanded ? 'Show less' : `See all (${count})`}
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

function Rail({ children }) {
  return <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1">{children}</div>
}

// Loading placeholders shaped like the real shelves/results, so the page
// never flashes a false "nothing here yet / no matches" empty state
// while data is still on its way.
function LibrarySkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading your library">
      <div className="space-y-2">
        <div className="h-4 w-24 animate-pulse rounded-full bg-muted" />
        <div className="grid grid-cols-2 gap-x-5 gap-y-6">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="space-y-1.5">
              <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-muted" />
              <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <div className="h-4 w-20 animate-pulse rounded-full bg-muted" />
        <div className="divide-y divide-border rounded-2xl border bg-card px-3">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex items-center gap-3 px-1 py-2.5">
              <div className="size-11 shrink-0 animate-pulse rounded-xl bg-muted" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3.5 w-2/3 animate-pulse rounded bg-muted" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function SearchSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Searching">
      <div className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="space-y-2">
            <div className="aspect-[2/3] w-full animate-pulse rounded-lg bg-muted" />
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <div className="h-4 w-20 animate-pulse rounded-full bg-muted" />
        <div className="divide-y divide-border rounded-2xl border bg-card px-3">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex items-center gap-3 px-1 py-2.5">
              <div className="size-11 shrink-0 animate-pulse rounded-xl bg-muted" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3.5 w-2/3 animate-pulse rounded bg-muted" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function EmptyState({ icon: Icon, tint = 'bg-muted text-muted-foreground', title, sub, action }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed px-6 py-10 text-center">
      <span className={`flex size-12 items-center justify-center rounded-2xl ${tint}`}>
        <Icon className="size-6" />
      </span>
      <p className="text-sm font-bold">{title}</p>
      {!!sub && <p className="max-w-xs text-xs text-muted-foreground">{sub}</p>}
      {!!action && <span className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</span>}
    </div>
  )
}

function SearchPageInner() {
  const searchParams = useSearchParams()
  const urlQ = (searchParams.get('q') || '').trim().slice(0, 120)
  const urlType = searchParams.get('type') || ''
  const firedFirst = useRef(false)
  // Paint the query on the very first frame: read it during initial render
  // (URL params + location fallback) instead of waiting for a sync effect
  // after navigation from home.
  const [q, setQ] = useState(() => {
    if (urlQ) return urlQ
    try {
      return (new URLSearchParams(window.location.search).get('q') || '').trim().slice(0, 120)
    } catch { return '' }
  })
  const [tab, setTab] = useState('')
  const [courses, setCourses] = useState([])
  const [spaces, setSpaces] = useState([])
  const [results, setResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [shelves, setShelves] = useState(null)
  const [levelLabel, setLevelLabel] = useState('')
  const [mockMode, setMockMode] = useState(false)
  const [videoModal, setVideoModal] = useState(null)
  const [expanded, setExpanded] = useState(null)
  // Filter rail (Perlego-style): course + uploader facets, title sort.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [facetQ, setFacetQ] = useState('')
  const [selCourses, setSelCourses] = useState([])
  const [selUploaders, setSelUploaders] = useState([])
  const [sort, setSort] = useState('relevance')
  // Scope: your level + department by default; Everything opts out.
  const [scopeMode, setScopeMode] = useState('mine')
  const [myDept, setMyDept] = useState('')
  const [myLevel, setMyLevel] = useState('')

  useEffect(() => {
    fetchJson('/api/courses', { ttl: TTL.list }).then(d => setCourses(Array.isArray(d) ? d : (d.docs || d.courses || []))).catch(() => {})
    fetchJson('/api/spaces?limit=50', { ttl: TTL.list }).then(d => setSpaces(Array.isArray(d) ? d : [])).catch(() => {})
    // type param handled by the URL-sync effect below
    let cancelled = false
    ;(async () => {
      // Sync the stored user from the server FIRST: the localStorage copy's
      // level can be stale (updated on another device, or a save that only
      // reached the DB) — trusting it made the shelves label + picks stick
      // on the old level (the stuck-at-200 bug) no matter how the user
      // updated their profile.
      try { await refreshStoredUser(true) } catch {}
      if (cancelled) return
      try {
        const u = getUser()
        const lv = u?.level || ''
        if (lv) setLevelLabel(lv)
        if (u?.department) setMyDept(u.department)
        if (lv) setMyLevel(lv)
        const sp = new URLSearchParams(window.location.search)
        const mock = sp.get('mock') === '1'
        if (mock) setMockMode(true)
        const qs = new URLSearchParams()
        if (lv) qs.set('level', lv)
        if (mock) qs.set('mock', '1')
        const qstr = qs.toString()
        // Fail-safe: if browse errors/hangs, stop skeletoning and show
        // the (honest) empty state instead of loading forever.
        const failSafe = setTimeout(() => { if (!cancelled) setShelves(prev => prev ?? {}) }, 12000)
        fetchJson(`/api/browse${qstr ? `?${qstr}` : ''}`, { ttl: TTL.list }).then(d => {
          clearTimeout(failSafe)
          if (d.error) { setShelves(prev => prev ?? {}); return }
          setShelves(d)
          if (d.level) setLevelLabel(d.level)
        }).catch(() => { clearTimeout(failSafe); setShelves(prev => prev ?? {}) })
      } catch {}
    })()
    return () => { cancelled = true }
  }, [])

  // Keep the input + tab in sync with the URL so home links (?q=, ?type=)
  // prefill instantly and client-side navigations refresh the search too.
  useEffect(() => {
    const t = urlType || ''
    if (['video', 'audio', 'folders'].includes(t)) setTab(t)
    else if (t === 'theory' || t === 'quiz' || t === 'qa') setTab('')
    else if (t === 'folder') setTab('folders')
    else if (t === 'notes') setTab('notes')
    else if (t === 'pdf') setTab('books')
    else if (!t) setTab('')
    // Only touch the input when the URL actually changed — never clobber
    // keystrokes while typing (typing updates q, not the URL).
    if (urlQ) setQ(prev => (prev === urlQ ? prev : urlQ))
    else setQ(prev => (prev === '' ? prev : ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQ, urlType])

  // One search across all study content; tabs/facets filter client-side.
  // First search (e.g. arriving with ?q=) fires instantly, later typing debounces.
  useEffect(() => {
    const needle = q.trim()
    if (needle.length < 2) { setResults(null); setSearching(false); return }
    setSearching(true)
    const wait = firedFirst.current ? 300 : 0
    firedFirst.current = true
    const t = setTimeout(() => {
      const params = new URLSearchParams({ q: needle, limit: '12' })
      fetchJson(`/api/search?${params.toString()}`, { ttl: TTL.list })
        .then(d => {
          if (!d.error) {
            setResults(d)
            try {
              const n = Object.values(d.groups || {}).reduce((a, arr) => a + (arr || []).length, 0)
              trackSearch({ query_string: needle, results_count: n, tab })
            } catch {}
          } else {
            // Failed search = honest empty result, not a silent blank.
            setResults(prev => prev ?? { groups: {} })
          }
        })
        .catch(() => setResults(prev => prev ?? { groups: {} }))
        .finally(() => setSearching(false))
    }, wait)
    return () => clearTimeout(t)
  }, [q, tab])

  const needle = q.trim().toLowerCase()
  const match = (s) => !needle || String(s || '').toLowerCase().includes(needle)
  const hitCourses = courses.filter(c => match(c.code) || match(c.title)).slice(0, 8)
  const hitSpaces = spaces.filter(s => match(s.name) || match(s.description)).slice(0, 8)
  const hasFallbackHits = hitCourses.length || hitSpaces.length

  // Flatten server groups into filterable book rows.
  const allItems = useMemo(() => {
    const g = results?.groups
    if (!g) return []
    const out = []
    const push = (arr, kind) => (arr || []).forEach(i => out.push({ ...i, kind: i.kind || kind }))
    push(g.notes, 'notes')
    push(g.pdf, 'pdf'); push(g.video, 'video'); push(g.audio, 'audio'); push(g.folders, 'folder')
    return out
  }, [results])

  // Default view is your world only: level + department. An explicit
  // course code in the query ("law 101") or the Everything toggle opts out.
  const scopeObj = useMemo(() => myScope(myDept, myLevel), [myDept, myLevel])
  const askedToken = useMemo(() => queryCourseToken(q), [q])
  const scoped = useMemo(() => {
    if (scopeMode !== 'mine' || !scopeObj || scopeObj.mode === 'all') return allItems
    return allItems.filter(i => inScopeOrAsked(i, scopeObj, askedToken))
  }, [allItems, scopeMode, scopeObj, askedToken])

  const tabbed = useMemo(() => {
    if (!tab) return scoped
    // Books = compiled books + PDFs. Notes stay out — they are not books.
    if (tab === 'books') return scoped.filter(i => ['book', 'pdf'].includes(i.kind))
    if (tab === 'notes') return scoped.filter(i => ['notes', 'text', 'image'].includes(i.kind))
    if (tab === 'folders') return scoped.filter(i => i.kind === 'folder')
    return scoped.filter(i => i.kind === tab)
  }, [scoped, tab])

  const courseCounts = useMemo(() => {
    const m = new Map()
    for (const i of tabbed) {
      const c = i.courseCode || 'General'
      m.set(c, (m.get(c) || 0) + 1)
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [tabbed])

  const uploaderCounts = useMemo(() => {
    const m = new Map()
    for (const i of tabbed) {
      const u = uploaderOf(i)
      m.set(u, (m.get(u) || 0) + 1)
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [tabbed])

  const filtered = useMemo(() => {
    let list = tabbed
    if (selCourses.length) list = list.filter(i => selCourses.includes(i.courseCode || 'General'))
    if (selUploaders.length) list = list.filter(i => selUploaders.includes(uploaderOf(i)))
    if (sort === 'az') list = [...list].sort((a, b) => String(a.title).localeCompare(String(b.title)))
    return list
  }, [tabbed, selCourses, selUploaders, sort])

  const books = filtered.filter(i => ['book', 'pdf'].includes(i.kind))
  const notesList = filtered.filter(i => ['notes', 'text', 'image'].includes(i.kind))
  const folderHits = filtered.filter(i => i.kind === 'folder')
  const videos = filtered.filter(i => i.kind === 'video')
  const audios = filtered.filter(i => i.kind === 'audio')

  function toggle(setter, v) {
    setter(prev => prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v])
  }

  const facetList = (entries, selected, onToggle) => {
    const f = facetQ.trim().toLowerCase()
    const rows = entries.filter(([name]) => !f || name.toLowerCase().includes(f))
    if (!rows.length) return <p className="px-1 py-2 text-xs text-muted-foreground">No matches.</p>
    return rows.map(([name, n]) => (
      <button key={name} onClick={() => onToggle(name)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted">
        <span className={`flex size-4 shrink-0 items-center justify-center rounded border ${selected.includes(name) ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40'}`}>
          {selected.includes(name) && <Check className="size-3" strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className="text-[11px] text-muted-foreground">{n}</span>
      </button>
    ))
  }

  const rail = (
    <div className="space-y-4">
      {scopeObj.mode !== 'all' && (
        <div>
          <h3 className="mb-1 px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Scope</h3>
          {['mine', 'all'].map(s => (
            <button key={s} onClick={() => setScopeMode(s)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted">
              <span className={`flex size-4 items-center justify-center rounded-full border ${scopeMode === s ? 'border-primary' : 'border-muted-foreground/40'}`}>
                {scopeMode === s && <span className="size-2 rounded-full bg-primary" />}
              </span>
              {s === 'mine' ? `My ${scopeObj.short}` : 'Everything'}
            </button>
          ))}
          <p className="px-2 pt-1 text-[11px] leading-snug text-muted-foreground">
            {scopeMode === 'mine'
              ? 'Only your level + department. Switch to see the whole bank.'
              : 'The whole bank, all levels and departments.'}
          </p>
        </div>
      )}
      <div>
        <div className="mb-1 flex items-center gap-2">
          <h3 className="flex-1 px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Course</h3>
          {(selCourses.length > 0) && <button onClick={() => setSelCourses([])} className="text-[11px] font-semibold text-primary">Clear</button>}
        </div>
        <input value={facetQ} onChange={e => setFacetQ(e.target.value)} placeholder="Filter…"
          className="mb-1 w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs outline-none placeholder:text-muted-foreground" />
        <div className="max-h-48 space-y-0.5 overflow-y-auto">
          {facetList(courseCounts, selCourses, (v) => toggle(setSelCourses, v))}
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-center gap-2">
          <h3 className="flex-1 px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Uploader</h3>
          {(selUploaders.length > 0) && <button onClick={() => setSelUploaders([])} className="text-[11px] font-semibold text-primary">Clear</button>}
        </div>
        <div className="max-h-40 space-y-0.5 overflow-y-auto">
          {facetList(uploaderCounts, selUploaders, (v) => toggle(setSelUploaders, v))}
        </div>
      </div>
      <div>
        <h3 className="mb-1 px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Sort by</h3>
        {['relevance', 'az'].map(s => (
          <button key={s} onClick={() => setSort(s)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted">
            <span className={`flex size-4 items-center justify-center rounded-full border ${sort === s ? 'border-primary' : 'border-muted-foreground/40'}`}>
              {sort === s && <span className="size-2 rounded-full bg-primary" />}
            </span>
            {s === 'relevance' ? 'Most relevant' : 'Title A–Z'}
          </button>
        ))}
      </div>
    </div>
  )

  // Shelf text splits by kind: compiled books (kind 'book'/source 'book')
  // go to Books; chapter/upload notes go to Notes. Theory never shelves.
  const shelfTexts = (shelves?.text || []).filter(t => t.source !== 'theory')
  const shelfBooksAll = shelfTexts.filter(t => t.kind === 'book' || t.source === 'book')
  const shelfNotesAll = shelfTexts.filter(t => t.kind !== 'book' && t.source !== 'book')
  // Shelves never show other levels/departments — browsing stays in your
  // world. Search-with-query and the Everything toggle are the way out.
  const mineOnly = scopeMode === 'mine' && scopeObj && scopeObj.mode !== 'all'
  const keepShelf = (i) => !mineOnly || inScopeOrAsked(i, scopeObj, null)
  const shelfVideos = (shelves?.videos || []).filter(keepShelf)
  const shelfAudio = (shelves?.audio || []).filter(keepShelf)
  const shelfPdf = (shelves?.pdf || []).filter(keepShelf)
  const shelfBooks = shelfBooksAll.filter(keepShelf)
  const shelfNotes = shelfNotesAll.filter(keepShelf)
  const shelfScopedEmpty = !shelfVideos.length && !shelfAudio.length && !shelfPdf.length && !shelfBooks.length && !shelfNotes.length

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 pb-24 pt-6">
      <div>
        <h1 className="text-2xl font-bold">Library</h1>
        <p className="text-xs text-muted-foreground">{levelLabel ? `${levelLabel} picks · PDFs, videos, audio & more` : 'Open resources · PDFs, videos, audio & more'}</p>
        {mockMode && <p className="mt-1 inline-block rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-600">Mock shelves — development only</p>}
      </div>

      <div className="flex items-center gap-2">
        <form
          onSubmit={e => { e.preventDefault(); try { document.getElementById('lib-search-input')?.blur() } catch {} }}
          className="flex flex-1 items-center gap-2 rounded-full border border-transparent bg-muted/70 px-4 py-3 transition-colors focus-within:border-primary/40 focus-within:bg-card"
        >
          <button type="submit" aria-label="Search" className="flex shrink-0 items-center justify-center rounded-full hover:text-foreground">
            <Search className="size-4 text-muted-foreground" />
          </button>
          <input id="lib-search-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Titles, topics, courses, authors…" className="w-full bg-transparent text-sm outline-none" enterKeyHint="search" />
        </form>
        <button onClick={() => setFiltersOpen(true)} aria-label="Filters"
          className={`relative flex size-11 shrink-0 items-center justify-center rounded-full ${(selCourses.length + selUploaders.length > 0 || scopeMode === 'all') ? 'border border-primary bg-primary/10' : 'bg-muted/70'}`}>
            <SlidersHorizontal className="size-4" />
            {selCourses.length + selUploaders.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {selCourses.length + selUploaders.length}
              </span>
            )}
          </button>
      </div>

      {/* Perlego-style tabs */}
      <div className="flex gap-5 overflow-x-auto border-b px-1 text-sm font-semibold">
        {TABS.map(t => (
          <button key={t.id || 'all'} onClick={() => { setTab(t.id); setExpanded(null) }}
            className={'shrink-0 pb-2 ' + (tab === t.id ? 'border-b-2 border-primary text-foreground' : 'text-muted-foreground')}>
            {t.label}
          </button>
        ))}
      </div>

      {!needle && shelves && !shelfScopedEmpty && (
        <>
          {!!(shelfPdf.length || shelfBooks.length) && (!tab || tab === 'books') && (
            <Shelf title="Books" Icon={BookOpen} count={shelfPdf.length + shelfBooks.length}>
              <BookGrid items={(() => {
                const pdfs = shelfPdf.map(p => ({ ...p, kind: 'pdf' }))
                const texts = shelfBooks.map(t => ({ ...t, kind: 'book' }))
                const mixed = []
                const n = Math.max(pdfs.length, texts.length)
                for (let i = 0; i < n; i++) {
                  if (pdfs[i]) mixed.push(pdfs[i])
                  if (texts[i]) mixed.push(texts[i])
                }
                return mixed
              })()} />
            </Shelf>
          )}

          {!!shelfNotes.length && (!tab || tab === 'notes') && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold">
                <NotebookPen className="size-4 text-muted-foreground" /> Notes
                {tab !== 'notes' && shelfNotes.length > 5 && (
                  <button onClick={() => setTab('notes')} className="ml-auto shrink-0 px-1 text-xs font-semibold text-primary">
                    See all ({shelfNotes.length})
                  </button>
                )}
              </h2>
              <div className="divide-y divide-border rounded-2xl border bg-card px-3">
                {shelfNotes.slice(0, tab === 'notes' ? shelfNotes.length : 5).map(t => (
                  <NoteRow key={t.id} item={{ ...t, kind: t.kind === 'image' ? 'image' : 'notes' }} />
                ))}
              </div>
            </section>
          )}

          {!!shelfVideos.length && (!tab || tab === 'video') && (
            <Shelf title="Videos" Icon={PlayCircle} count={shelfVideos.length}>
              {/* Mobile: compact vertical list (space-efficient, natural scroll).
                  PC+: horizontal rail of full video cards. */}
              <div className="divide-y divide-border rounded-2xl border bg-card px-3 sm:hidden">
                {shelfVideos.slice(0, tab === 'video' ? shelfVideos.length : 5).map(v => <VideoRow key={v.id} item={v} onOpen={setVideoModal} />)}
              </div>
              <div className="hidden sm:block">
                <Rail>{shelfVideos.slice(0, 8).map(v => <VideoCard key={v.id} item={v} onOpen={setVideoModal} />)}</Rail>
              </div>
            </Shelf>
          )}

          {!!shelfAudio.length && (!tab || tab === 'audio') && (
            <Shelf title="Audio" Icon={Headphones} count={shelfAudio.length}
              expanded={expanded === 'audio'} onSeeAll={() => setExpanded(expanded === 'audio' ? null : 'audio')}>
              {expanded === 'audio' ? (
                <div className="divide-y divide-border rounded-2xl border bg-card px-3">{shelfAudio.map(a => <AudioRow key={a.id} item={a} />)}</div>
              ) : (
                <>
                  <div className="divide-y divide-border rounded-2xl border bg-card px-3 sm:hidden">
                    {shelfAudio.slice(0, 5).map(a => <AudioRow key={a.id} item={a} />)}
                  </div>
                  <div className="hidden sm:block">
                    <Rail>{shelfAudio.slice(0, 8).map(a => <AudioTile key={a.id} item={a} />)}</Rail>
                  </div>
                </>
              )}
            </Shelf>
          )}

        </>
      )}

      {!needle && shelves && !shelfScopedEmpty && !!tab && (() => {
        const counts = { books: (shelfPdf || []).length + (shelfBooks || []).length, notes: (shelfNotes || []).length, video: (shelfVideos || []).length, audio: (shelfAudio || []).length }
        if (tab === 'folders' || (counts[tab] || 0) > 0) return null
        return (
          <EmptyState
            icon={SearchX}
            tint="bg-amber-500/15 text-amber-600"
            title={tab === 'folders' ? 'Folders need a search' : `No ${TABS.find(t => t.id === tab)?.label || tab} here yet`}
            sub={tab === 'folders' ? 'Type above to find your curated collections.' : 'New uploads for your courses will appear here automatically.'}
            action={
              <button onClick={() => { setTab(''); setExpanded(null) }} className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
                Show everything
              </button>
            }
          />
        )
      })()}

      {!needle && !shelves && <LibrarySkeleton />}

      {!needle && shelves && shelfScopedEmpty && (
        mineOnly ? (
          <EmptyState
            icon={Search}
            tint="bg-sky-500/15 text-sky-600"
            title="Nothing here yet"
            action={<>
              <Link href="/contributors" className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">Upload for my courses</Link>
              <button onClick={() => setScopeMode('all')} className="rounded-xl border px-4 py-2 text-xs font-bold">Browse everything</button>
            </>}
          />
        ) : (
          <EmptyState
            icon={LibraryBig}
            tint="bg-violet-500/15 text-violet-600"
            title="Your library is filling up"
            sub="Uploads from everyone appear here automatically. Add the first file from My Files."
            action={<>
              <Link href="/folders" className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">Open My Files</Link>
              <Link href="/search?mock=1" className="rounded-xl border px-4 py-2 text-xs font-bold">Preview samples</Link>
              {(!myDept || !myLevel) && (
                <Link href="/profile/settings" className="rounded-xl border border-primary/40 px-4 py-2 text-xs font-bold text-primary">Set department & level</Link>
              )}
            </>}
          />
        )
      )}

      {!!needle && needle.length >= 2 && (
        <div className="md:grid md:grid-cols-[200px_1fr] md:gap-5">
          <aside className="hidden md:block">
            <div className="sticky top-20 space-y-4">{rail}</div>
          </aside>
          <div className="min-w-0 space-y-5">
            {searching && !results && <SearchSkeleton />}
            {searching && results && <p className="px-1 text-xs text-muted-foreground" role="status">Searching…</p>}
            {results && filtered.length === 0 && !tab && !searching && (
              <EmptyState
                icon={SearchX}
                tint="bg-amber-500/15 text-amber-600"
                title="No matches"
                sub={`Nothing${q ? ` for “${q}”` : ''}${mineOnly ? ' in your courses' : ''}${selCourses.length + selUploaders.length > 0 ? ' with these filters' : ''}.`}
                action={<>
                  {(selCourses.length + selUploaders.length > 0) && (
                    <button onClick={() => { setSelCourses([]); setSelUploaders([]) }} className="rounded-xl border px-4 py-2 text-xs font-bold">
                      Clear filters
                    </button>
                  )}
                  {mineOnly && allItems.length > 0 && (
                    <button onClick={() => setScopeMode('all')} className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
                      Search everything
                    </button>
                  )}
                </>}
              />
            )}
            {results && !!tab && filtered.length === 0 && !searching && (
              <EmptyState
                icon={SearchX}
                tint="bg-amber-500/15 text-amber-600"
                title={tabbed.length === 0 ? `No ${TABS.find(t => t.id === tab)?.label || tab} here` : 'No matches with these filters'}
                sub={`Nothing${q ? ` for “${q}”` : ''} in this tab${mineOnly ? ' in your courses' : ''}${selCourses.length + selUploaders.length > 0 || (tabbed.length > 0) ? ' with these filters' : ''}.`}
                action={<>
                  {(selCourses.length + selUploaders.length > 0) && (
                    <button onClick={() => { setSelCourses([]); setSelUploaders([]) }} className="rounded-xl border px-4 py-2 text-xs font-bold">
                      Clear filters
                    </button>
                  )}
                  <button onClick={() => { setTab(''); setExpanded(null) }} className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
                    Show everything
                  </button>
                  {mineOnly && allItems.length > 0 && (
                    <button onClick={() => setScopeMode('all')} className="rounded-xl border px-4 py-2 text-xs font-bold">
                      Search everything
                    </button>
                  )}
                </>}
              />
            )}

            {!!books.length && (
              <section className="space-y-3">
                <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold">
                  <BookOpen className="size-4 text-muted-foreground" /> Books
                </h2>
                <BookGrid items={books} />
              </section>
            )}
            {!!notesList.length && (
              <section className="space-y-2">
                <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold">
                  <NotebookPen className="size-4 text-muted-foreground" /> Notes
                </h2>
                <div className="divide-y divide-border rounded-2xl border bg-card px-3">
                  {notesList.map(item => <NoteRow key={item.id} item={item} />)}
                </div>
              </section>
            )}
            {!!folderHits.length && (
              <section className="space-y-2">
                <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold">
                  <Folder className="size-4 text-muted-foreground" /> Folders
                </h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {folderHits.map(item => <FolderCard key={item.id} item={item} />)}
                </div>
              </section>
            )}
            {!!videos.length && (
              <section className="space-y-3">
                <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold">
                  <PlayCircle className="size-4 text-muted-foreground" /> Videos
                </h2>
                <div className="divide-y divide-border rounded-2xl border bg-card px-3 sm:hidden">
                  {videos.map(item => <VideoRow key={item.id} item={item} onOpen={setVideoModal} />)}
                </div>
                <div className="hidden gap-3 sm:grid sm:grid-cols-2">
                  {videos.map(item => <VideoCard key={item.id} item={item} className="w-full" onOpen={setVideoModal} />)}
                </div>
              </section>
            )}
            {!!audios.length && (
              <section className="space-y-1">
                <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold">
                  <Headphones className="size-4 text-muted-foreground" /> Audio
                </h2>
                <div className="divide-y divide-border">{audios.map(item => <AudioRow key={item.id} item={item} />)}</div>
              </section>
            )}
            {hasFallbackHits && filtered.length === 0 && !searching && (
              <>
                {!!hitCourses.length && (
                  <section className="space-y-2">
                    <h2 className="px-1 text-sm font-bold">Courses</h2>
                    {hitCourses.map(c => (
                      <Link key={c.code || c.title} href={`/${(c.code || '').toLowerCase().replace(/\s+/g, '')}`} className="block rounded-xl border bg-card p-3 text-sm hover:bg-muted">
                        <span className="font-semibold">{c.code}</span> <span className="text-muted-foreground">{c.title}</span>
                      </Link>
                    ))}
                  </section>
                )}
                {!!hitSpaces.length && (
                  <section className="space-y-2">
                    <h2 className="px-1 text-sm font-bold">Study groups</h2>
                    {hitSpaces.map(s => (
                      <Link key={s._id} href={`/groups/${s._id}`} className="block rounded-xl border bg-card p-3 text-sm hover:bg-muted">
                        <span className="font-semibold">{s.name}</span>
                        <span className="block text-xs text-muted-foreground">{s.memberCount || 0} members · {s.intent || 'steady-a'}</span>
                      </Link>
                    ))}
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {filtersOpen && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setFiltersOpen(false)} />
          <div className="fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto border-l bg-background p-4">
            <div className="flex items-center gap-2">
              <h2 className="flex-1 text-base font-bold">Filters</h2>
              <button onClick={() => setFiltersOpen(false)} aria-label="Close filters" className="flex size-8 items-center justify-center rounded-lg hover:bg-muted">
                <X className="size-4" />
              </button>
            </div>
            {rail}
            <button onClick={() => setFiltersOpen(false)} className="mt-auto rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground">
              Show {filtered.length} result{filtered.length === 1 ? '' : 's'}
            </button>
          </div>
        </>
      )}

      {videoModal && <VideoModal item={videoModal} onClose={() => setVideoModal(null)} />}
    </div>
  )
}

// Q&A rail card + row: theory questions are questions, not books.
function FolderCard({ item }) {
  return (
    <Link href={item.href || '/folders'} className="flex items-center gap-3 rounded-2xl border bg-card p-3 hover:bg-muted/60">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600"><Folder className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{item.title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{item.subtitle || 'Curated collection'}</span>
      </span>
      <SaveToFolder icon payload={savePayload(item, 'folder')} />
    </Link>
  )
}

function VideoCard({ item, wide, className, onOpen }) {
  const vid = ytId(item.url)
  const thumb = item.thumb || (vid ? `https://img.youtube.com/vi/${vid}/hqdefault.jpg` : null)
  const playable = !!(vid || item.url)
  const fbTarget = feedbackTargetFor(item)
  const opener = thumb ? (
    <button onClick={() => playable && onOpen?.(item)} className="relative block aspect-video w-full bg-black text-left" aria-label={`Play ${item.title}`}>
      <img src={thumb} alt={item.title} className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" loading="lazy" />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-9 items-center justify-center rounded-full bg-black/60 shadow-sm backdrop-blur-sm">
          <Play className="size-4 text-white" fill="white" />
        </span>
      </span>
    </button>
  ) : (
    <button onClick={() => playable && onOpen?.(item)} className="flex aspect-video w-full items-center justify-center bg-muted" aria-label={`Play ${item.title}`}>
      <Play className="size-8 text-muted-foreground" fill="currentColor" />
    </button>
  )
  return (
    <div className={(wide ? 'w-full' : (className || 'w-56 shrink-0 snap-start')) + ' group overflow-hidden rounded-2xl border bg-card'}>
      {opener}
      <div className="flex items-start gap-1.5 p-3">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-sm font-semibold leading-snug">{item.title}</span>
          {(item.subtitle || fbTarget) && (
            <span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
              {item.subtitle && <span className="truncate">{item.subtitle}</span>}
              {fbTarget && (
                <span className="-mr-1 shrink-0">
                  <MaterialFeedback compact collection={fbTarget.collection} id={fbTarget.id} title={item.title} />
                </span>
              )}
            </span>
          )}
        </span>
        {sharePathFor(item) && (
          <ShareButton title={item.title} subtitle={item.subtitle || item.courseCode || null} path={sharePathFor(item)} coverUrl={thumb} />
        )}
        <SaveToFolder icon payload={savePayload(item, 'video')} />
      </div>
    </div>
  )
}

// Compact mobile video row: small thumb left, title/meta right — uses
// phone space far better than a horizontal rail or full-width card.
function VideoRow({ item, onOpen }) {
  const vid = ytId(item.url)
  const thumb = item.thumb || (vid ? `https://img.youtube.com/vi/${vid}/hqdefault.jpg` : null)
  const playable = !!(vid || item.url)
  const fbTarget = feedbackTargetFor(item)
  return (
    <div className="flex items-center gap-3 px-1 py-2.5 transition-colors hover:bg-muted/40">
      <button onClick={() => playable && onOpen?.(item)} aria-label={`Play ${item.title}`}
        className="relative block aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-black text-left">
        {thumb ? (
          <img src={thumb} alt={item.title} className="size-full object-cover" loading="lazy" />
        ) : (
          <span className="flex size-full items-center justify-center">
            <Play className="size-5 text-muted-foreground" fill="currentColor" />
          </span>
        )}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-7 items-center justify-center rounded-full bg-black/60 backdrop-blur-sm">
            <Play className="size-3 text-white" fill="white" />
          </span>
        </span>
      </button>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-sm font-semibold leading-snug">{item.title}</span>
        {(item.subtitle || fbTarget) && (
          <span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
            {item.subtitle && <span className="truncate">{item.subtitle}</span>}
            {fbTarget && (
              <span className="-mr-1 shrink-0">
                <MaterialFeedback compact collection={fbTarget.collection} id={fbTarget.id} title={item.title} />
              </span>
            )}
          </span>
        )}
      </span>
      {sharePathFor(item) && (
        <ShareButton title={item.title} subtitle={item.subtitle || item.courseCode || null} path={sharePathFor(item)} coverUrl={thumb} />
      )}
      <SaveToFolder icon payload={savePayload(item, 'video')} />
    </div>
  )
}

function AudioTile({ item }) {
  const art = item.art || null
  return (
    <div className="w-44 shrink-0 snap-start rounded-2xl border bg-card p-3">
      {art ? (
        item.url ? (
          <a href={item.url} target="_blank" rel="noreferrer" className="block aspect-square w-full overflow-hidden rounded-xl">
            <img src={art} alt={item.title} className="size-full object-cover" loading="lazy" />
          </a>
        ) : (
          <span className="block aspect-square w-full overflow-hidden rounded-xl">
            <img src={art} alt={item.title} className="size-full object-cover" loading="lazy" />
          </span>
        )
      ) : item.url ? (
        <a href={item.url} target="_blank" rel="noreferrer" className="flex size-12 items-center justify-center rounded-full bg-green-500">
          <Music className="size-5 text-white" />
        </a>
      ) : (
        <span className="flex size-12 items-center justify-center rounded-full bg-green-500/15">
          <Music className="size-5 text-green-500" />
        </span>
      )}
      <p className="mt-2 line-clamp-2 text-xs font-bold leading-snug">{item.title}</p>
      {item.subtitle && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.subtitle}</p>}
      <div className="mt-1 flex items-center justify-between gap-1">
        {feedbackTargetFor(item) ? (
          <span className="-ml-1.5">
            <MaterialFeedback compact collection={feedbackTargetFor(item).collection} id={feedbackTargetFor(item).id} title={item.title} />
          </span>
        ) : <span />}
        <span className="flex items-center gap-0.5">
          {sharePathFor(item) && (
            <ShareButton title={item.title} subtitle={item.subtitle || item.courseCode || null} path={sharePathFor(item)} coverUrl={art} />
          )}
          <SaveToFolder icon payload={savePayload(item, 'audio')} />
        </span>
      </div>
    </div>
  )
}

function AudioRow({ item }) {
  return (
    <div className="flex items-center gap-3 px-1 py-2.5">
      {item.url ? (
        <a href={item.url} target="_blank" rel="noreferrer" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-green-500">
          <Music className="size-4 text-white" />
        </a>
      ) : (
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-green-500/15">
          <Music className="size-4 text-green-500" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{item.title}</span>
        {(item.subtitle || feedbackTargetFor(item)) && (
          <span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
            {item.subtitle && <span className="truncate">{item.subtitle}</span>}
            {feedbackTargetFor(item) && (
              <span className="-mr-1 shrink-0">
                <MaterialFeedback compact collection={feedbackTargetFor(item).collection} id={feedbackTargetFor(item).id} title={item.title} />
              </span>
            )}
          </span>
        )}
      </span>
      {sharePathFor(item) && (
        <ShareButton title={item.title} subtitle={item.subtitle || item.courseCode || null} path={sharePathFor(item)} coverUrl={item.art || item.thumb || null} />
      )}
      <SaveToFolder icon payload={savePayload(item, 'audio')} />
    </div>
  )
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="mx-auto flex min-h-dvh w-full max-w-2xl items-center justify-center px-4"><p className="text-sm text-muted-foreground">Loading library…</p></div>}>
      <SearchPageInner />
    </Suspense>
  )
}
