import type { Meeting } from '@platform/contracts';
import { useCallback, useEffect, useState } from 'react';
import { isAbsent } from './labels';
import { lastSequence } from './use-meeting';

/** The agents stop after this many answers without a word from the person, to spare their plans. */
export const TALK_LIMIT = 30;
/** Lets the page show the last answer before the next round is asked for. */
const ASK_MS = 200;

interface Talk {
  /** Answers after this entry count. */
  from: number;
  /** How many there were when the last round was asked for. */
  before: number;
  asking: boolean;
}

interface KeepTalkingOptions {
  meeting: Meeting;
  /** Nobody has a turn, the person is silent, and hardly anything is left to read aloud. */
  idle: boolean;
  /** Asks for one more round. */
  ask: () => Promise<boolean>;
  onLimit: () => void;
}

/**
 * Asks for one round after the other, until the person stops it or the limit is reached. The page
 * does this, so the agents also stop when it is closed.
 */
export function useKeepTalking({ meeting, idle, ask, onLimit }: KeepTalkingOptions) {
  const [talk, setTalk] = useState<Talk | null>(null);
  const answers = talk
    ? meeting.entries.filter(({ fromAgent, sequence }) => fromAgent && sequence > talk.from).length
    : 0;
  const possible = meeting.participants.filter((agent) => !isAbsent(agent)).length > 1;

  const due = talk !== null && !talk.asking && idle;
  const limitReached = answers >= TALK_LIMIT;
  // A round without any answer means that nobody is there any more.
  const goesOn = possible && !limitReached && answers > (talk?.before ?? 0);
  useEffect(() => {
    if (!due) return;
    const timer = setTimeout(() => {
      if (!goesOn) {
        setTalk(null);
        if (limitReached) onLimit();
        return;
      }
      setTalk((known) => known && { ...known, before: answers, asking: true });
      void ask().then((asked) => {
        setTalk((known) => (asked ? known && { ...known, asking: false } : null));
      });
    }, ASK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [due, goesOn, limitReached, answers, ask, onLimit]);

  const { entries } = meeting;
  const begin = useCallback(() => {
    setTalk({ from: lastSequence(entries), before: 0, asking: false });
  }, [entries]);
  const stop = useCallback(() => {
    setTalk(null);
  }, []);
  return { talking: talk !== null, answers, possible, begin, stop };
}
