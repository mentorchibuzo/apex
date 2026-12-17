import { NextResponse } from 'next/server'
import { getUserFromToken } from '@/lib/auth-server'
import { generateTasks, programmeCodeOf, prefixesForProgramme } from '@/lib/contributor-tasks'

export const dynamic = 'force-dynamic'

// GET — open contribution tasks generated from real gaps in the bank.
// Defaults to the signed-in user's own department (their programme's
// course-code prefixes); ?scope=all widens to the public catalogue,
// ?dept=CODE scopes explicitly.
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    let programme = null
    let prefixes = null
    if (searchParams.get('scope') !== 'all') {
      const user = await getUserFromToken(request).catch(() => null)
      programme = programmeCodeOf(searchParams.get('dept') || user?.department)
      prefixes = programme ? prefixesForProgramme(programme) : null
    }
    const { tasks, total } = await generateTasks({ prefixes })
    return NextResponse.json({
      tasks,
      total,
      scope: prefixes ? 'department' : 'all',
      programme,
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load tasks' }, { status: 500 })
  }
}
