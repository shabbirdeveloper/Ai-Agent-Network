/** Long enough for a context that may start, short enough not to be noticed. */
const START_MS = 500;

/**
 * Plays sound that was loaded. It uses Web Audio, because once a person has touched the page that may
 * also start later, when an answer arrives. Phones refuse this to an ordinary audio element.
 */
export class SoundPlayer {
  #context: AudioContext | null = null;
  #source: AudioBufferSourceNode | null = null;

  /** Call this while the person touches the page. */
  unlock = () => {
    if (!('AudioContext' in window)) return;
    this.#context ??= new AudioContext();
    if (this.#context.state !== 'running') void this.#context.resume().catch(() => undefined);
  };

  /** Whether the browser lets this page make a sound now. */
  async ready(): Promise<boolean> {
    this.unlock();
    const context = this.#context;
    if (!context) return false;
    if (context.state === 'running') return true;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve(false);
      }, START_MS);
      context.resume().then(
        () => {
          clearTimeout(timer);
          resolve(true);
        },
        () => {
          clearTimeout(timer);
          resolve(false);
        },
      );
    });
  }

  decode(data: ArrayBuffer): Promise<AudioBuffer> {
    if (!this.#context) return Promise.reject(new Error('There is no sound in this browser'));
    return this.#context.decodeAudioData(data);
  }

  /** Never calls onEnd after stop. */
  play(buffer: AudioBuffer, onEnd: () => void) {
    if (!this.#context) return;
    const source = this.#context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.#context.destination);
    source.onended = () => {
      if (this.#source !== source) return;
      this.#source = null;
      onEnd();
    };
    this.#source = source;
    source.start();
  }

  stop() {
    const source = this.#source;
    this.#source = null;
    source?.stop();
  }

  close() {
    this.stop();
    void this.#context?.close().catch(() => undefined);
    this.#context = null;
  }
}
