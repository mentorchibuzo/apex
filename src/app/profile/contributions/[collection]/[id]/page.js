'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { ContributionDetailBody } from '@/components/ContributionDetailBody'

// Standalone deep-link version (notifications, shared URLs). In-app clicks
// from the contributions lists open the same body in a sheet instead.
export default function ContributionDetailPage({ params }) {
  const { collection, id } = use(params)
  const [backHref, setBackHref] = useState('/profile/contributions')

  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get('from') === 'review') setBackHref('/profile/review')
    } catch {}
  }, [])

  return (
    <div className="min-h-dvh bg-background pb-28">
      <div className="mx-auto w-full max-w-xl px-4 pt-4">
        <div className="flex items-center gap-3 py-2">
          <Link href={backHref} aria-label="Go back" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
            <ArrowLeft size={18} />
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">Your contribution</h1>
        </div>
        <div className="pt-2">
          <ContributionDetailBody collection={collection} id={id} />
        </div>
        <Link href="/contribute" className="mt-3 block rounded-xl border p-3 text-center text-sm font-bold">Add another contribution</Link>
      </div>
    </div>
  )
}
