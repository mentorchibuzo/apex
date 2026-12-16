'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Auth is DISABLED for now — /auth just bounces home.
// To re-enable, restore the email-first flow (see git history).
export default function AuthPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/');
  }, [router]);
  return null;
}
