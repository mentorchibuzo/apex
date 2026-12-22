'use client'

import { Suspense, useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { getToken, isAdmin } from '@/lib/auth'
import { ArrowLeft, ChevronRight, GitMerge, Pencil } from 'lucide-react'
import { motion } from 'motion/react'
import TikTokTabs from '@/components/TikTokTabs'
import BottomSheet from '@/components/BottomSheet'
import { ReviewDetailBody } from '@/components/ReviewDetailBody'
import { Preview, StatusBadge, KIND_ICON, timeAgo } from '@/components/ReviewPreview'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

const ORDER = ['pending', 'conflicts', 'suggest', 'recent']

function getAuthHeaders() {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

// The list is just the list: one compact row per request. Tapping a row
// opens that request IN CONTEXT — a sheet over this same list — while the
// URL gains ?item=<collection>:<id> (deep-linkable, back button closes it).
function ReviewRow({ item, onOpen }) {
  const Icon = item.collection === 'suggestions' ? Pencil : (KIND_ICON[item.kind] || KIND_ICON.file)
  return (
    <button type="button" onClick={() => onOpen(item)} className="flex w-full items-center gap-2.5 rounded-xl border bg-card p-2.5 text-left transition hover:bg-accent/50">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted"><Icon className="size-4 text-muted-foreground" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-bold">{item.title}</span>
        <span className="block truncate text-[10px] text-muted-foreground">
          {[item.courseCode, item.topic, item.author ? `by ${item.author}` : null, timeAgo(item.createdAt || item.reviewedAt)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <StatusBadge status={item.status} />
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

function ReviewPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialTab = ORDER.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'pending'
  const [tab, setTab] = useState(initialTab)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [keepMap, setKeepMap] = useState({})
  const [error, setError] = useState('')
  const [dir, setDir] = useState(1)

  // In-context sheet state lives in the URL: ?tab=…&item=<collection>:<id>
  const openParts = (searchParams.get('item') || '').split(':')
  const openItem = openParts.length === 2 && openParts[0] && openParts[1] ? { collection: openParts[0], id: openParts[1] } : null

  function setUrl(nextTab, itemKey) {
    const qs = new URLSearchParams({ tab: nextTab })
    if (itemKey) qs.set('item', itemKey)
    router.replace(`/admin/review?${qs.toString()}`, { scroll: false })
  }

  function goTab(v) {
    setDir(ORDER.indexOf(v) >= ORDER.indexOf(tab) ? 1 : -1)
    setTab(v)
    setUrl(v, null)
  }

  function handleOpen(item) {
    setUrl(tab, `${item.collection}:${item.id}`)
  }

  function handleClose() {
    setUrl(tab, null)
  }

  function handleDone() {
    handleClose()
    load()
  }

  function stepTab(d) {
    const i = ORDER.indexOf(tab)
    const n = Math.min(ORDER.length - 1, Math.max(0, i + d))
    if (ORDER[n] !== tab) goTab(ORDER[n])
  }

  async function load() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/admin/review', { headers: getAuthHeaders() })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Failed to load')
      setData(d)
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    if (!isAdmin()) { router.push('/auth'); return }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function act(collection, id, action, extra = {}) {
    setBusy(`${collection}:${id}:${action}`)
    try {
      const res = await fetch('/api/admin/review', { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ collection, id, action, ...extra }) })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Action failed')
      await load()
    } catch (e) { setError(e.message) }
    finally { setBusy('') }
  }

  async function merge(group, gi) {
    const keepId = keepMap[gi] || group.find(i => !i.live)?.id || group[0].id
    const keeper = group.find(i => i.id === keepId) || group[0]
    const dropIds = group.filter(i => i.id !== keepId && !i.live && i.collection === keeper.collection).map(i => i.id)
    setBusy(`merge:${gi}`)
    try {
      const res = await fetch('/api/admin/review', { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ collection: keeper.collection, action: 'merge', keepId, dropIds }) })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Merge failed')
      await load()
    } catch (e) { setError(e.message) }
    finally { setBusy('') }
  }

  const pending = data?.pending || []
  const conflicts = data?.conflicts || []
  const recent = data?.recent || []
  const suggestions = data?.suggestions || []

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pb-28 pt-4">
      <div className="flex items-center gap-2">
        <Link href="/admin" aria-label="Back to admin" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted"><ArrowLeft className="size-4" /></Link>
        <h1 className="flex-1 text-lg font-bold">Review queue</h1>
        {(data?.counts?.pending ?? 0) > 0 && (
          <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-600">{data.counts.pending} waiting</span>
        )}
      </div>

      <div className="border-b">
        <TikTokTabs
          tabs={[
            { id: 'pending', label: 'Pending', count: pending.length },
            { id: 'conflicts', label: 'Conflicts', count: conflicts.length },
            { id: 'suggest', label: 'Edits', count: suggestions.length },
            { id: 'recent', label: 'Recent' },
          ]}
          active={tab}
          onChange={goTab}
        />
      </div>
      {(() => {
        const bits = []
        if (pending.length) bits.push(`${pending.length} waiting`)
        if (conflicts.length) bits.push(`${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}`)
        if (suggestions.length) bits.push(`${suggestions.length} suggested edit${suggestions.length === 1 ? '' : 's'}`)
        if (!bits.length) return null
        return <p className="px-1 text-center text-[11px] font-semibold text-muted-foreground">{bits.join(' · ')} — tap one to review it</p>
      })()}

      {error && <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-500">{error}</p>}

      <motion.div
        key={tab}
        initial={{ opacity: 0, x: 48 * dir }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 34 }}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.5}
        onDragEnd={(_, info) => {
          if (info.offset.x < -80) stepTab(1)
          else if (info.offset.x > 80) stepTab(-1)
        }}
      >
      {loading ? (
        <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
      ) : tab === 'pending' ? (
        pending.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-8 text-center">
            <p className="text-2xl">✅</p>
            <p className="mt-2 text-sm font-bold">Queue clear</p>
            <p className="text-xs text-muted-foreground">New editor publishes will land here.</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {pending.map(item => <ReviewRow key={`${item.collection}:${item.id}`} item={item} onOpen={handleOpen} />)}
          </div>
        )
      ) : tab === 'conflicts' ? (
        conflicts.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-8 text-center">
            <p className="text-2xl">🔍</p>
            <p className="mt-2 text-sm font-bold">No conflicts</p>
            <p className="text-xs text-muted-foreground">Items that look like duplicates will be grouped here side-by-side.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {conflicts.map((group, gi) => (
              <Card key={gi} className="overflow-hidden p-0">
                <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2">
                  <GitMerge className="size-4 text-muted-foreground" />
                  <p className="flex-1 text-xs font-black">Possible duplicate · {group[0]?.courseCode || 'General'} ({group.length})</p>
                </div>
                <div className={`grid gap-2 p-3 ${group.length > 2 ? '' : 'sm:grid-cols-2'}`}>
                  {group.map(item => {
                    const Icon = KIND_ICON[item.kind] || KIND_ICON.file
                    const keepId = keepMap[gi] || group.find(i => !i.live)?.id || group[0].id
                    const checked = keepId === item.id
                    return (
                      <div key={`${item.collection}:${item.id}`} className={`space-y-2 rounded-xl border p-3 ${checked ? 'border-green-500 bg-green-500/5' : ''}`}>
                        <label className="flex cursor-pointer items-center gap-2">
                          {!item.live && (
                            <input type="radio" name={`keep-${gi}`} checked={checked}
                              onChange={() => setKeepMap(m => ({ ...m, [gi]: item.id }))} className="size-4 accent-green-600" />
                          )}
                          <Icon className="size-4 shrink-0 text-muted-foreground" />
                          <button type="button" onClick={() => handleOpen(item)} className="min-w-0 flex-1 truncate text-left text-xs font-bold hover:text-primary">{item.title}</button>
                          <StatusBadge status={item.status} live={item.live} />
                        </label>
                        <p className="truncate text-[11px] text-muted-foreground">{[item.topic, item.author ? `by ${item.author}` : null, timeAgo(item.createdAt), item.collection].filter(Boolean).join(' · ')}</p>
                        <div className="max-h-40 overflow-y-auto rounded-lg bg-muted/40 p-2">
                          <Preview item={item} compact />
                        </div>
                        {!item.live && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act(item.collection, item.id, 'reject')} className="h-8 text-xs text-red-500">Reject</Button>
                            <Button size="sm" disabled={!!busy} onClick={() => act(item.collection, item.id, 'approve')} className="h-8 bg-green-600 text-xs hover:bg-green-700">Approve</Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="border-t p-3">
                  <Button disabled={!!busy} onClick={() => merge(group, gi)} className="w-full bg-green-600 hover:bg-green-700">
                    {busy === `merge:${gi}` ? 'Merging…' : <><GitMerge className="mr-1.5 size-4" /> Merge — keep selected, reject the rest</>}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : tab === 'suggest' ? (
        suggestions.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-8 text-center">
            <p className="text-2xl">✏️</p>
            <p className="mt-2 text-sm font-bold">No suggested edits</p>
            <p className="text-xs text-muted-foreground">Learner-proposed fixes will land here for review.</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {suggestions.map(s => <ReviewRow key={`suggestions:${s.id}`} item={s} onOpen={handleOpen} />)}
          </div>
        )
      ) : (
        recent.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-xs text-muted-foreground">No decisions yet.</p>
        ) : (
          <div className="space-y-1.5">
            {recent.map(item => <ReviewRow key={`${item.collection}:${item.id}`} item={item} onOpen={handleOpen} />)}
          </div>
        )
      )}
      </motion.div>

      {openItem && (
        <BottomSheet title="Review request" onClose={handleClose}>
          <ReviewDetailBody collection={openItem.collection} id={openItem.id} onDone={handleDone} />
        </BottomSheet>
      )}
    </div>
  )
}

export default function ReviewPage() {
  return (
    <Suspense>
      <ReviewPageContent />
    </Suspense>
  )
}
