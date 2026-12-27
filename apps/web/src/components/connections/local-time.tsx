'use client';

import { useSyncExternalStore } from 'react';

const OPTIONS = { dateStyle: 'medium', timeStyle: 'short' } as const;
const never = () => () => undefined;

/** A moment in the reader's own time zone. The server does not know it and writes UTC first. */
export function LocalTime({ at }: { at: string }) {
  const text = useSyncExternalStore(
    never,
    () => new Date(at).toLocaleString('en-GB', OPTIONS),
    () => `${new Date(at).toLocaleString('en-GB', { ...OPTIONS, timeZone: 'UTC' })} UTC`,
  );
  return <time dateTime={at}>{text}</time>;
}
