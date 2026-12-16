import { NextResponse } from 'next/server'
import { generateTasks } from '@/lib/contributor-tasks'

export const dynamic = 'force-dynamic'

// GET — open contribution tasks generated from real gaps in the bank
// (courses with topics but missing PDFs/videos/questions/notes).
export async function GET() {
  try {
    const tasks = await generateTasks()
    return NextResponse.json({ tasks, generatedAt: new Date().toISOString() })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load tasks' }, { status: 500 })
  }
}
