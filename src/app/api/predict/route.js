import { NextResponse } from 'next/server'
import { getUserFromToken } from '@/lib/auth-server'
import { analyzeCourse, composePredictions } from '@/lib/predictor'

export const dynamic = 'force-dynamic'

// GET /api/predict?course=COS%20201&count=8
//   ?analysis=1 — bank analysis only (hot topics, gaps, format mix), public.
//   default     — signed-in only: analysis + composed predictions.
// Prediction quality comes from src/lib/predictor.js (frequency, recency,
// concept coverage); this route is a thin transport over it.
function trimAnalysis(analysis) {
  return { ...analysis, hotQuestions: (analysis.hotQuestions || []).slice(0, 8) }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const course = String(searchParams.get('course') || '').trim()
    if (!course) return NextResponse.json({ error: 'course required' }, { status: 400 })
    const count = Math.min(Math.max(Number(searchParams.get('count')) || 8, 1), 12)

    if (searchParams.get('analysis') === '1') {
      const analysis = await analyzeCourse(course)
      return NextResponse.json({ analysis: trimAnalysis(analysis) })
    }

    const user = await getUserFromToken(request)
    if (!user) {
      const analysis = await analyzeCourse(course)
      return NextResponse.json({ error: 'Sign in to generate predictions', analysis: trimAnalysis(analysis), predictions: [] }, { status: 401 })
    }

    const { analysis, predictions, mode } = await composePredictions(course, count)
    return NextResponse.json({ analysis: trimAnalysis(analysis), predictions, mode })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Prediction failed' }, { status: 500 })
  }
}
