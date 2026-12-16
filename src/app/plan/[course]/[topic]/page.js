'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'

// /plan/[course]/[topic] moved to /[course]/[topic]. Keep the old URL working.
export default function PlanTopicRedirect() {
  const { course, topic } = useParams()
  const router = useRouter()
  useEffect(() => {
    const q = typeof window !== 'undefined' ? window.location.search : ''
    router.replace(`/${course}/${topic}${q}`)
  }, [course, topic, router])
  return null
}
