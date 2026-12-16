'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Old Games hub now lives at /practice. Keep /games as a redirect so
// old links don't break — sub-routes (/games/sprint etc) still work.
export default function GamesRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/practice');
  }, [router]);
  return null;
}
