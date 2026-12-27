import type { MeetingLanguage, NaturalVoice } from '@platform/contracts';
import { z } from 'zod';

const ADDRESS = 'https://texttospeech.googleapis.com/v1/text:synthesize';
/** The page waits for this, and reads the words with a voice of the browser when it takes longer. */
const TIMEOUT_MS = 6_000;

/** Google has no Chirp voice for Pakistan. The language is the same. */
const LOCALE: Readonly<Record<MeetingLanguage, string>> = {
  'ur-PK': 'ur-IN',
  'hi-IN': 'hi-IN',
  'en-US': 'en-US',
};

const success = z.object({ audioContent: z.base64().min(1) });
const failure = z.object({
  error: z.object({
    status: z.string(),
    details: z.array(z.object({ reason: z.string().optional() })).optional(),
  }),
});

export interface SpokenWords {
  text: string;
  language: MeetingLanguage;
  voice: NaturalVoice;
}

/** Turns words into an MP3. */
export type Synthesizer = (words: SpokenWords) => Promise<Buffer>;

/** Google Cloud Text-to-Speech. The key goes only into the header, never into an address or a log. */
export function createGoogleSynthesizer(apiKey: string, request = fetch): Synthesizer {
  return async ({ text, language, voice }) => {
    const languageCode = LOCALE[language];
    const response = await request(ADDRESS, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode, name: `${languageCode}-Chirp3-HD-${voice}` },
        audioConfig: { audioEncoding: 'MP3' },
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const { data } = failure.safeParse(body);
      const reason = data?.error.details?.find((detail) => detail.reason)?.reason;
      throw new Error(
        `Google's voice service answered ${response.status} ${reason ?? data?.error.status ?? ''}`.trim(),
      );
    }
    return Buffer.from(success.parse(body).audioContent, 'base64');
  };
}
