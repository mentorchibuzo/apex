'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { isAdmin } from '@/lib/auth'
import { ReviewDetailBody } from '@/components/ReviewDetailBody'

const TABS = ['pending', 'conflicts', 'suggest', 'recent']

// Standalone deep-link version (notifications, shared URLs). In-app clicks
// from the queue open the same body in a sheet over the list instead.
export default function ReviewItemPage({ params }) {
  const { collection, id } = use(params)
  const router = useRouter()
  const [fromTab, setFromTab] = useState('pending')
  const backHref = `/admin/review?tab=${fromTab}`

  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('from')
      if (t && TABS.includes(t)) setFromTab(t)
    } catch {}
    if (!isAdmin()) router.replace('/auth')
  }, [router])

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pb-28 pt-4">
      <div className="flex items-center gap-2">
        <Link href={backHref} aria-label="Back to review queue" className="flex size-9 items-center justify-center rounded-lg border hover:bg-muted"><ArrowLeft className="size-4" /></Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-bold">Review request</h1>
      </div>
      <ReviewDetailBody collection={collection} id={id} onDone={() => router.push(backHref)} />
    </div>
  )
}
