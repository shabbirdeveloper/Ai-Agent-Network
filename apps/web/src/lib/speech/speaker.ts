import { splitForSpeech } from '@platform/contracts';
import { SoundPlayer } from './sound-player';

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

/** Loads the sound of one piece of a text. */
export type SoundLoader = (part: number, signal: AbortSignal) => Promise<ArrayBuffer>;

export interface Speech {
  /** Who is heard. */
  agentId: string;
  text: string;
  language: string;
  /** The browser's own voice. */
  voice?: SpeechSynthesisVoice | undefined;
  /** Tells agents apart when they have to share a voice. */
  pitch: number;
  /** A natural voice. When it fails, the browser's own reads on. */
  sound?: SoundLoader | undefined;
}

export interface SpeakerState {
  /** Something is being read or about to be, so the microphone has to stay closed. */
  busy: boolean;
  /** The agent that is really heard now, or null. */
  agentId: string | null;
  /** The words that are heard now. */
  text: string | null;
  /** How many texts wait behind the one that is read. */
  waiting: number;
  /** A natural voice could not be loaded, so none is asked for until the person wants to try again. */
  soundFailed: boolean;
}

const QUIET = { busy: false, agentId: null, text: null, waiting: 0 };
export const SILENT: SpeakerState = { ...QUIET, soundFailed: false };

/** Reads texts aloud one after the other and says whose text is heard at the moment. */
export class Speaker {
  #queue: Speech[] = [];
  #state = SILENT;
  #listeners = new Set<() => void>();
  #player = new SoundPlayer();
  /** Replaced when the queue is dropped, so that late events of old texts are ignored. */
  #round = new AbortController();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  state = (): SpeakerState => this.#state;

  /** Browsers allow sound only after the person has touched the page. */
  unlock = () => {
    this.#player.unlock();
  };

  say(speech: Speech) {
    this.#queue.push(speech);
    if (this.#state.busy) this.#set({ waiting: this.#queue.length });
    else this.#next();
  }

  stop() {
    this.#round.abort();
    this.#round = new AbortController();
    this.#queue = [];
    this.#player.stop();
    if (this.#state.busy && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    this.#set(QUIET);
  }

  /** Stops and gives the sound device back. It can still be used afterwards. */
  close() {
    this.stop();
    this.#player.close();
  }

  retrySound() {
    this.#set({ soundFailed: false });
  }

  #set(change: Partial<SpeakerState>) {
    const next = { ...this.#state, ...change };
    const { busy, agentId, text, waiting, soundFailed } = this.#state;
    if (
      busy === next.busy &&
      agentId === next.agentId &&
      text === next.text &&
      waiting === next.waiting &&
      soundFailed === next.soundFailed
    ) {
      return;
    }
    this.#state = next;
    for (const listener of this.#listeners) listener();
  }

  #next() {
    const speech = this.#queue.shift();
    if (!speech) {
      this.#set(QUIET);
      return;
    }
    this.#set({ busy: true, agentId: null, text: null, waiting: this.#queue.length });
    const chunks = splitForSpeech(speech.text);
    if (speech.sound && !this.#state.soundFailed) {
      void this.#playSounds(speech, speech.sound, chunks);
    } else {
      this.#useBrowser(speech, chunks);
    }
  }

  async #playSounds(speech: Speech, load: SoundLoader, chunks: readonly string[]) {
    const { signal } = this.#round;
    const stopped = () => signal.aborted;
    // Asked before anything is loaded, because loading uses up the month's free amount.
    const ready = await this.#player.ready();
    if (stopped()) return;
    if (!ready) {
      this.#useBrowser(speech, chunks);
      return;
    }
    const prepare = async (part: number) => this.#player.decode(await load(part, signal));
    let upcoming = chunks.length > 0 ? prepare(0) : null;
    for (const [part, text] of chunks.entries()) {
      try {
        const buffer = await upcoming;
        if (stopped()) return;
        // Loaded while this one is heard, so that there is no gap between sentences.
        upcoming = part + 1 < chunks.length ? prepare(part + 1) : null;
        upcoming?.catch(() => undefined);
        if (!buffer) break;
        this.#set({ busy: true, agentId: speech.agentId, text });
        await new Promise<void>((resolve) => {
          signal.addEventListener(
            'abort',
            () => {
              resolve();
            },
            { once: true },
          );
          this.#player.play(buffer, resolve);
        });
      } catch {
        if (stopped()) return;
        this.#set({ agentId: null, text: null, soundFailed: true });
        this.#useBrowser(speech, chunks.slice(part));
        return;
      }
      if (stopped()) return;
    }
    this.#next();
  }

  #useBrowser({ agentId, language, voice, pitch }: Speech, texts: readonly string[]) {
    const { signal } = this.#round;
    const chunks = voice ? [...texts] : [];
    const speakChunk = () => {
      if (signal.aborted) return;
      const chunk = chunks.shift();
      if (chunk === undefined || !voice) {
        this.#next();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = language;
      utterance.voice = voice;
      utterance.pitch = pitch;
      // Shown as speaking only once sound really starts.
      utterance.onstart = () => {
        if (!signal.aborted) this.#set({ busy: true, agentId, text: chunk });
      };
      utterance.onend = speakChunk;
      utterance.onerror = speakChunk;
      window.speechSynthesis.speak(utterance);
    };
    speakChunk();
  }
}
