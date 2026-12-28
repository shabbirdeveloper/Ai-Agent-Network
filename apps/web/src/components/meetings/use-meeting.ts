'use client';

import { meetingSchema, type Meeting, type MeetingEntry } from '@platform/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Often while an answer is on its way, seldom otherwise. */
const BUSY_MS = 500;
const IDLE_MS = 3_000;
/** Asked again after this, because the next question waits for the answer to this one. */
const TIMEOUT_MS = 10_000;
const FAILURES_TO_SHOW = 3;

export const lastSequence = (entries: readonly MeetingEntry[]) => entries.at(-1)?.sequence ?? 0;

/** Keeps a meeting up to date and reports each new entry once. */
export function useMeeting(initial: Meeting, onEntries: (entries: MeetingEntry[]) => void) {
  const [meeting, setMeeting] = useState(initial);
  const [failures, setFailures] = useState(0);
  const newest = useRef(lastSequence(initial.entries));
  /** Counts the requests, because an old answer can arrive after a newer one. */
  const requests = useRef({ sent: 0, shown: 0 });
  const handler = useRef(onEntries);
  useEffect(() => {
    handler.current = onEntries;
  });

  const path = `/api/meetings/${initial.organizationId}/${initial.id}`;
  const refresh = useCallback(async () => {
    const request = ++requests.current.sent;
    try {
      const response = await fetch(`${path}?after=${newest.current}`, {
        cache: 'no-store',
        // A redirect means that the session has ended.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const next = meetingSchema.parse(await response.json());
      if (request < requests.current.shown) return;
      requests.current.shown = request;
      // Two answers can overlap, so an entry may arrive twice.
      const added = next.entries.filter(({ sequence }) => sequence > newest.current);
      newest.current = Math.max(newest.current, lastSequence(added));
      setMeeting((known) => ({ ...next, entries: [...known.entries, ...added] }));
      setFailures(0);
      if (added.length > 0) handler.current(added);
    } catch {
      setFailures((count) => count + 1);
    }
  }, [path]);

  const busy = meeting.participants.some(({ waitingTurn }) => waitingTurn !== null);
  // After the end only the minutes can still arrive.
  const following = meeting.live || meeting.minutesBy !== null;
  useEffect(() => {
    if (!following) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One after the other, so that a slow server does not get more questions than it can answer.
    const askLater = () => {
      timer = setTimeout(
        () => {
          void refresh().then(() => {
            if (!controller.signal.aborted) askLater();
          });
        },
        busy ? BUSY_MS : IDLE_MS,
      );
    };
    askLater();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [following, busy, refresh]);

  return { meeting, busy, refresh, offline: failures >= FAILURES_TO_SHOW };
}
