'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { isAdmin } from '@/lib/auth'
import { RequestDetailBody } from '@/components/RequestDetailBody'

const FILTERS = ['pending', 'approved', 'declined', 'all']

// Standalone deep-link version. In-app clicks from the requests list open
// the same body in a sheet over the list instead.
export default function AdminRequestDetailPage({ params }) {
  const { id } = use(params)
  const router = useRouter()
  const [fromFilter, setFromFilter] = useState('pending')
  const backHref = `/admin/requests?status=${fromFilter}`

  useEffect(() => {
    try {
      const f = new URLSearchParams(window.location.search).get('from')
      if (f && FILTERS.includes(f)) setFromFilter(f)
    } catch {}
    if (!isAdmin()) router.replace('/auth')
  }, [router])

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-3 px-4 pb-24 pt-4">
      <div className="flex items-center gap-2">
        <Link href={backHref} aria-label="Back to contributor requests" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted"><ArrowLeft className="size-4" /></Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-bold">Contributor request</h1>
      </div>
      <RequestDetailBody id={id} onDone={() => router.push(backHref)} />
    </div>
  )
}
