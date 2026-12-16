'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'

// /plan/[course] moved to /[course]. Keep the old URL working.
export default function PlanCourseRedirect() {
  const { course } = useParams()
  const router = useRouter()
  useEffect(() => {
    const q = typeof window !== 'undefined' ? window.location.search : ''
    router.replace(`/${course}${q}`)
  }, [course, router])
  return null
}
