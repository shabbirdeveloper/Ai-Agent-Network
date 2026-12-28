type RecognitionResult = ArrayLike<{ transcript: string }> & { isFinal?: boolean };

/** The part of the browser's speech recognition that is used here. TypeScript does not know it. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

const recognitionClass = (): RecognitionClass | undefined => {
  const scope = globalThis as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
};

export const canListen = () => recognitionClass() !== undefined;

/** A pause this long ends what the person says. */
const PAUSE_MS = 1_500;
/** The browser has already waited for a pause before it calls the words final. */
const PAUSE_AFTER_FINAL_MS = 700;

const PROBLEMS: Readonly<Record<string, string>> = {
  'not-allowed':
    'The microphone is blocked. Allow it for this site in your browser, then try again.',
  'service-not-allowed': 'This browser does not allow speech recognition here. Type instead.',
  'audio-capture': 'No microphone was found.',
  network: 'The browser could not reach its speech service. Try again, or type instead.',
  'language-not-supported': 'This browser cannot understand this language. Type instead.',
};

export interface MicrophoneState {
  listening: boolean;
  /** What has been understood so far. */
  heard: string;
  problem: string | null;
}

export const MICROPHONE_OFF: MicrophoneState = { listening: false, heard: '', problem: null };

/** Turns one spoken contribution at a time into text. */
export class Microphone {
  #state = MICROPHONE_OFF;
  #listeners = new Set<() => void>();
  #recognition: Recognition | null = null;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  state = (): MicrophoneState => this.#state;

  #set(change: Partial<MicrophoneState>) {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** Listens until the person pauses, then hands over the text. Silence hands over nothing. */
  start(language: string, onText: (text: string) => void) {
    const Recognition = recognitionClass();
    if (this.#recognition || !Recognition) return;
    const recognition = new Recognition();
    recognition.lang = language;
    // Android repeats earlier words in continuous mode.
    recognition.continuous = !/android/i.test(navigator.userAgent);
    recognition.interimResults = true;
    let pause: ReturnType<typeof setTimeout> | undefined;
    recognition.onresult = ({ results }) => {
      const heard = Array.from(results, (result) => result[0]?.transcript ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      this.#set({ heard });
      clearTimeout(pause);
      const isFinal = results[results.length - 1]?.isFinal === true;
      pause = setTimeout(
        () => {
          recognition.stop();
        },
        isFinal ? PAUSE_AFTER_FINAL_MS : PAUSE_MS,
      );
    };
    recognition.onerror = ({ error }) => {
      this.#set({ problem: PROBLEMS[error] ?? null });
    };
    recognition.onend = () => {
      clearTimeout(pause);
      if (this.#recognition !== recognition) return;
      const { heard } = this.#state;
      this.#recognition = null;
      this.#set({ listening: false, heard: '' });
      if (heard) onText(heard);
    };
    this.#recognition = recognition;
    this.#set({ listening: true, heard: '', problem: null });
    try {
      recognition.start();
    } catch {
      this.#recognition = null;
      this.#set({ listening: false, problem: 'The microphone could not start. Try again.' });
    }
  }

  /** Stops listening and hands over what was heard. */
  finish() {
    this.#recognition?.stop();
  }

  /** Stops listening and forgets what was heard. */
  cancel() {
    const recognition = this.#recognition;
    if (!recognition) return;
    this.#recognition = null;
    recognition.abort();
    this.#set({ listening: false, heard: '' });
  }
}
