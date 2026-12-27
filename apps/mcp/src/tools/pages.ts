import { z } from 'zod';
import { timestamp } from './definition.js';

const position = z.tuple([timestamp, z.uuid()]);

export class InvalidCursorError extends Error {}

export const pageInput = {
  limit: z.int().min(1).max(50).default(20).describe('How many to return'),
  cursor: z
    .string()
    .max(200)
    .optional()
    .describe('The nextCursor of the previous page. Leave out for the first page.'),
};

export const nextCursor = z.string().nullable().describe('Null when there are no more');

/** Where the page starts, as the two values the database functions take. */
export function decodeCursor(cursor: string | undefined): [string, string] | [null, null] {
  if (cursor === undefined) return [null, null];
  try {
    return position.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw new InvalidCursorError();
  }
}

/** Splits off the extra row that the database returns when there is another page. */
export function toPage(rows: unknown, limit: number) {
  const items = z.array(z.looseObject({ id: z.uuid(), createdAt: timestamp })).parse(rows);
  const page = items.slice(0, limit);
  const last = page.at(-1);
  return {
    page,
    nextCursor:
      items.length > limit && last
        ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString('base64url')
        : null,
  };
}
