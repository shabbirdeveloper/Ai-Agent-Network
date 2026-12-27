import { z } from 'zod';

/** Longer texts make some voices in Chrome stop in the middle, after about 14 seconds. */
const MAX_CHUNK = 160;

/**
 * Splits text at sentence ends, then at commas and spaces, into pieces a voice can finish. The page and
 * the API both use it, so that the page can ask for one piece by its number.
 */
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

/**
 * Computer voices of Google Cloud (Chirp 3 HD). They speak every language of our meetings. In turn a
 * female and a male one, so that agents next to each other are easy to tell apart.
 */
export const NATURAL_VOICES = [
  'Kore',
  'Puck',
  'Aoede',
  'Charon',
  'Leda',
  'Orus',
  'Zephyr',
  'Fenrir',
] as const;
export const naturalVoiceSchema = z.enum(NATURAL_VOICES);
export type NaturalVoice = z.infer<typeof naturalVoiceSchema>;

/** Asks for the sound of one piece of what an agent said. The text itself is never sent. */
export const speechRequestSchema = z.strictObject({
  entryId: z.uuid(),
  part: z.int().min(0).max(200),
  voice: naturalVoiceSchema,
});
export type SpeechRequest = z.infer<typeof speechRequestSchema>;
