export interface CameraState {
  status: 'off' | 'starting' | 'on';
  /** The picture. It is only ever shown on this page. */
  stream: MediaStream | null;
  /** The device holds the picture back for a moment, as phones do for another app. */
  paused: boolean;
  problem: string | null;
}

export const CAMERA_OFF: CameraState = {
  status: 'off',
  stream: null,
  paused: false,
  problem: null,
};

const PROBLEMS: Readonly<Record<string, string>> = {
  NotAllowedError: 'The camera is blocked. Allow it for this site in your browser, then try again.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
};
const OTHER_PROBLEM = 'The camera could not start. Try again.';

const release = (stream: MediaStream | null) => {
  for (const track of stream?.getTracks() ?? []) track.stop();
};

/** The person's own camera. The picture stays in the browser: nothing here records or sends it. */
export class Camera {
  #state = CAMERA_OFF;
  #listeners = new Set<() => void>();
  /** Changes when the camera is turned off, so that a permission given too late has no effect. */
  #round = 0;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  state = (): CameraState => this.#state;

  #set(state: CameraState) {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  async start() {
    if (this.#state.status !== 'off') return;
    this.#round += 1;
    const round = this.#round;
    this.#set({ ...CAMERA_OFF, status: 'starting' });
    let stream: MediaStream;
    try {
      // Never with sound: on phones that would take the microphone away from speech recognition.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
    } catch (error) {
      if (round !== this.#round) return;
      const name = error instanceof Error ? error.name : '';
      this.#set({ ...CAMERA_OFF, problem: PROBLEMS[name] ?? OTHER_PROBLEM });
      return;
    }
    if (round !== this.#round) {
      release(stream);
      return;
    }
    const [track] = stream.getVideoTracks();
    const showPaused = (paused: boolean) => () => {
      if (round === this.#round) this.#set({ ...this.#state, paused });
    };
    track?.addEventListener('mute', showPaused(true));
    track?.addEventListener('unmute', showPaused(false));
    // Fires when the device or the person takes the camera away, not after stop().
    track?.addEventListener('ended', () => {
      if (round === this.#round) this.stop('The camera was turned off by your device.');
    });
    this.#set({ status: 'on', stream, paused: track?.muted ?? false, problem: null });
  }

  /** Releases the camera, so that its light goes out. */
  stop(problem: string | null = null) {
    this.#round += 1;
    release(this.#state.stream);
    this.#set({ ...CAMERA_OFF, problem });
  }
}
