/** Longer texts make some voices in Chrome stop in the middle, after about 14 seconds. */
const MAX_CHUNK = 160;

/** Splits text at sentence ends, then at commas and spaces, into pieces a voice can finish. */
export function splitForSpeech(text: string): string[] {
  const chunks: string[] = [];
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?।۔؟])\s*/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  for (const sentence of sentences) {
    let rest = sentence;
    while (rest.length > MAX_CHUNK) {
      const part = rest.slice(0, MAX_CHUNK);
      const comma = Math.max(part.lastIndexOf(', '), part.lastIndexOf('، '));
      const space = part.lastIndexOf(' ');
      const end = comma > MAX_CHUNK / 2 ? comma + 1 : space > 0 ? space : MAX_CHUNK;
      chunks.push(rest.slice(0, end).trim());
      rest = rest.slice(end).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks;
}

export type Voice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI'>;

const base = (tag: string) => tag.toLowerCase().split(/[-_]/)[0];

/** Voices for a language. The same region comes first, and natural voices before others. */
export function voicesFor<T extends Voice>(voices: readonly T[], language: string): T[] {
  const score = ({ lang, name }: T) =>
    (lang.replace('_', '-').toLowerCase() === language.toLowerCase() ? 2 : 0) +
    (/natural|google/i.test(name) ? 1 : 0);
  return voices
    .filter(({ lang }) => base(lang) === base(language))
    .sort((one, other) => score(other) - score(one));
}

export interface Speech {
  /** Who is heard. */
  agentId: string;
  text: string;
  language: string;
  voice: SpeechSynthesisVoice;
  /** Tells agents apart when they have to share a voice. */
  pitch: number;
}

export interface SpeakerState {
  /** Something is being read or about to be, so the microphone has to stay closed. */
  busy: boolean;
  /** The agent that is really heard now, or null. */
  agentId: string | null;
  /** The words that are heard now. */
  text: string | null;
}

export const SILENT: SpeakerState = { busy: false, agentId: null, text: null };

/** Reads texts aloud one after the other and says whose text is heard at the moment. */
export class Speaker {
  #queue: Speech[] = [];
  #state = SILENT;
  #listeners = new Set<() => void>();
  /** Changes when the queue is dropped, so that late events of old texts are ignored. */
  #round = 0;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  state = (): SpeakerState => this.#state;

  say(speech: Speech) {
    this.#queue.push(speech);
    if (!this.#state.busy) this.#next();
  }

  stop() {
    this.#round += 1;
    this.#queue = [];
    if (this.#state.busy) window.speechSynthesis.cancel();
    this.#set(SILENT);
  }

  #set(state: SpeakerState) {
    const { busy, agentId, text } = this.#state;
    if (busy === state.busy && agentId === state.agentId && text === state.text) return;
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  #next() {
    const speech = this.#queue.shift();
    if (!speech) {
      this.#set(SILENT);
      return;
    }
    this.#set({ busy: true, agentId: null, text: null });
    const round = this.#round;
    const chunks = splitForSpeech(speech.text);
    const speakChunk = () => {
      if (round !== this.#round) return;
      const chunk = chunks.shift();
      if (chunk === undefined) {
        this.#next();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = speech.language;
      utterance.voice = speech.voice;
      utterance.pitch = speech.pitch;
      // Shown as speaking only once sound really starts.
      utterance.onstart = () => {
        if (round !== this.#round) return;
        this.#set({ busy: true, agentId: speech.agentId, text: chunk });
      };
      utterance.onend = speakChunk;
      utterance.onerror = speakChunk;
      window.speechSynthesis.speak(utterance);
    };
    speakChunk();
  }
}
