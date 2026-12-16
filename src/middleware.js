import { NextResponse } from 'next/server'

// Auth is DISABLED for now: every page is public, no sign-in wall.
// To re-enable, restore the gating logic (see git history).
export function middleware() {
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/plan/:path*',
    '/folders/:path*',
    '/wallet/:path*',
    '/streak/:path*',
    '/notifications/:path*',
    '/messages/:path*',
    '/dm/:path*',
    '/profile/:path*',
    '/:course',
    '/:a/:b',
  ],
}
