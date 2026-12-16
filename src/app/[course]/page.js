'use client'

import { notFound, useParams } from 'next/navigation'
import CoursePlanView from '@/components/CoursePlanView'

// Centralized course page: /cyb201 serves the full plan-style view.
// Static routes (plan, practice, courses, …) take precedence, so only
// genuine course slugs land here. Anything else → 404.
function isCourseSlug(slug) {
  return /^[a-z]{2,12}\d{1,4}$/i.test(String(slug || ''))
}

export default function ShortCoursePage() {
  const { course } = useParams()
  if (!isCourseSlug(course)) notFound()
  return <CoursePlanView slug={course} backHref="/" />
}
