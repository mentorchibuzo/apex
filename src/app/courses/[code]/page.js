'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'

// Course pages are centralized at /[course]. This old tabbed view now
// redirects there. Sub-routes (/courses/[code]/quiz, /theory,
// /flashcards) keep working — only this index moved.
export default function CourseIndexRedirect() {
  const { code } = useParams()
  const router = useRouter()
  useEffect(() => {
    router.replace('/' + String(code || '').toLowerCase().replace(/\s+/g, ''))
  }, [code, router])
  return null
}
