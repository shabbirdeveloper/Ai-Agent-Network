import type { SpeechRequest } from '@platform/contracts';

/** After this the browser's own voice reads instead. */
const TIMEOUT_MS = 8_000;

/** Loads the sound of one piece of an answer from our server. */
export async function loadSpeech(
  meetingPath: string,
  request: SpeechRequest,
  signal: AbortSignal,
): Promise<ArrayBuffer> {
  const response = await fetch(`${meetingPath}/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
    cache: 'no-store',
    // A redirect means that the session has ended.
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return response.arrayBuffer();
}
