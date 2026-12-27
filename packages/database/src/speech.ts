import { splitForSpeech, type MeetingLanguage, type SpeechRequest } from '@platform/contracts';
import type { Queryable } from './database.js';

export type SpokenPart =
  | { status: 'counted'; text: string; language: MeetingLanguage }
  | { status: 'missing' | 'repeated' | 'used_up' };

/**
 * Finds the words and counts them against the month before they are sent anywhere. The caller must not
 * send them unless the transaction was committed with the status "counted".
 */
export async function takeSpokenPart(
  tx: Queryable,
  organizationId: string,
  meetingId: string,
  { entryId, part }: Pick<SpeechRequest, 'entryId' | 'part'>,
  monthlyLimit: number,
): Promise<SpokenPart> {
  const found = await tx.query<{ entry: { body: string; language: MeetingLanguage } | null }>(
    'select private.read_spoken_entry($1, $2, $3) as entry',
    [organizationId, meetingId, entryId],
  );
  const entry = found.rows[0]?.entry;
  const text = entry && splitForSpeech(entry.body)[part];
  if (!text) return { status: 'missing' };
  const counted = await tx.query<{ status: 'counted' | 'repeated' | 'used_up' }>(
    'select private.count_spoken_part($1, $2, $3, $4, $5, $6) as status',
    // The service counts characters, not the units of a JavaScript string.
    [organizationId, meetingId, entryId, part, Array.from(text).length, monthlyLimit],
  );
  const status = counted.rows[0]?.status;
  if (!status) throw new Error('count_spoken_part returned nothing');
  return status === 'counted' ? { status, text, language: entry.language } : { status };
}
