import LiveSessionShell from '@/components/live/LiveSessionShell'

export const metadata = {
  title: 'Live Session — Apex',
  description: 'Study together in a live room: massive workspace, small people strip, break blockouts and check-in questions.',
}

// /practice/live — mock phase: any code (or none) opens the demo session.
// Phase 2 resolves the code to a real live_sessions doc server-side.
export default async function LiveSessionPage({ searchParams }) {
  const sp = (await searchParams) || {}
  const code = sp.code ? String(sp.code).slice(0, 24) : null
  return <LiveSessionShell code={code} />
}
