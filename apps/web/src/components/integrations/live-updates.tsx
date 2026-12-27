'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { REFRESH_SECONDS } from '@/components/connections/labels';

/** Several changes often arrive together, for example a call and its result. */
const SETTLE_MS = 400;

/**
 * Reloads the page's data when the server says that something changed. The timed refresh stays on:
 * it covers a lost connection, and states that change only because time passes.
 */
export function LiveUpdates({
  organizationId,
  agentId,
}: {
  organizationId: string;
  agentId: string;
}) {
  const router = useRouter();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const query = new URLSearchParams({ organizationId, agentId });
    const source = new EventSource(`/api/live?${query.toString()}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    source.addEventListener('ready', () => {
      setLive(true);
    });
    source.addEventListener('error', () => {
      setLive(false);
    });
    source.addEventListener('changed', () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        router.refresh();
      }, SETTLE_MS);
    });
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [router, organizationId, agentId]);
  return (
    <>
      <AutoRefresh />
      <p className="text-sm text-muted-foreground">
        {live
          ? 'This page updates as soon as something happens.'
          : `This page updates every ${REFRESH_SECONDS} seconds.`}
      </p>
    </>
  );
}
