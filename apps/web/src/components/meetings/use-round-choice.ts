import { DISCUSSION_ROUNDS, MAX_ROUNDS } from '@platform/contracts';
import { useState, useSyncExternalStore } from 'react';

/** How often each agent speaks when everyone is asked, or that they go on until they are stopped. */
export type RoundChoice = number | 'non-stop';

const KEY = 'meeting-rounds';
const never = () => () => undefined;

function remembered(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    // Some browsers forbid it in private windows.
    return null;
  }
}

function choiceOf(value: string | null): RoundChoice {
  if (value === 'non-stop') return value;
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 && count <= MAX_ROUNDS ? count : DISCUSSION_ROUNDS;
}

/** Remembered in this browser, so that the next meeting begins with the same choice. */
export function useRoundChoice() {
  const [chosen, setChosen] = useState<RoundChoice | null>(null);
  const before = useSyncExternalStore(never, remembered, () => null);
  const choose = (choice: RoundChoice) => {
    setChosen(choice);
    try {
      localStorage.setItem(KEY, String(choice));
    } catch {
      // It still counts for this meeting.
    }
  };
  return [chosen ?? choiceOf(before), choose] as const;
}
