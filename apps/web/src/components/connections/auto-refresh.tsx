'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { REFRESH_SECONDS } from './labels';

/** Reloads the page's data from the server while the page is on screen. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, REFRESH_SECONDS * 1_000);
    return () => {
      clearInterval(timer);
    };
  }, [router]);
  return null;
}
