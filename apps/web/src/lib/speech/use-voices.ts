'use client';

import { useSyncExternalStore } from 'react';

const NONE: SpeechSynthesisVoice[] = [];
let known = NONE;

const synthesis = () => ('speechSynthesis' in window ? window.speechSynthesis : null);

function subscribe(listener: () => void) {
  const source = synthesis();
  source?.addEventListener('voiceschanged', listener);
  return () => {
    source?.removeEventListener('voiceschanged', listener);
  };
}

/** The same array until the browser has other voices, as React needs it. */
function read() {
  const voices = synthesis()?.getVoices() ?? NONE;
  if (
    voices.length !== known.length ||
    voices.some(({ voiceURI }, index) => voiceURI !== known[index]?.voiceURI)
  ) {
    known = voices;
  }
  return known;
}

/** The voices of this browser. Empty on the server, and at first in browsers that load them late. */
export const useVoices = () => useSyncExternalStore(subscribe, read, () => NONE);
