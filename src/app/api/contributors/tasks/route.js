import { NextResponse } from 'next/server'
import { getUserFromToken } from '@/lib/auth-server'
import { generateTasks, programmeCodeOf, prefixesForProgramme, organizerScope, computeTierHolders, tierOfUser } from '@/lib/contributor-tasks'
import { userUniversityOf } from '@/lib/curriculum'

export const dynamic = 'force-dynamic'

// GET — open contribution tasks generated from real gaps in the bank.
// scope=organize: tasks inside the signed-in organizer's territory
// (level/department/faculty/school scope, slot-filtered holders only).
// Otherwise defaults to the user's department; ?scope=all is public.
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const scopeParam = searchParams.get('scope')
    const course = searchParams.get('course') || null

    if (scopeParam === 'organize') {
      const user = await getUserFromToken(request).catch(() => null)
      if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      const email = String(user.email).toLowerCase()
      const { holders, pointsBy } = await computeTierHolders()
      const myTier = tierOfUser(user, pointsBy[email] || 0, holders)
      const scope = organizerScope(user, pointsBy[email] || 0, myTier)
      if (!scope) return NextResponse.json({ error: 'Organizers only' }, { status: 403 })
      const { tasks, total, courses } = await generateTasks({ prefixes: scope.prefixes, digit: scope.digit, university: userUniversityOf(user), course })
      return NextResponse.json({
        tasks,
        total,
        courses,
        course,
        scope: 'organize',
        tier: scope.tier,
        scopeLabel: scope.label,
        generatedAt: new Date().toISOString(),
      })
    }

    let programme = null
    let prefixes = null
    let university = null
    if (scopeParam !== 'all') {
      const user = await getUserFromToken(request).catch(() => null)
      programme = programmeCodeOf(searchParams.get('dept') || user?.department)
      prefixes = programme ? prefixesForProgramme(programme) : null
      university = userUniversityOf(user)
    }
    const { tasks, total, courses } = await generateTasks({ prefixes, university, course })
    return NextResponse.json({
      tasks,
      total,
      courses,
      course,
      scope: prefixes ? 'department' : 'all',
      programme,
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Could not load tasks' }, { status: 500 })
  }
}
