import type { Database, Queryable } from './database.js';

export interface UserIdentity {
  id: string;
  claims: Readonly<Record<string, unknown>>;
}

/**
 * Runs work as a signed-in user. The transaction switches to the "authenticated" role and exposes
 * the verified claims to auth.uid(), so row level security decides what the queries can touch.
 * Both settings are transaction-local and cannot leak to the next user of a pooled connection.
 */
export function withUser<T>(
  database: Database,
  user: UserIdentity,
  work: (tx: Queryable) => Promise<T>,
): Promise<T> {
  return database.transaction(async (tx) => {
    // Setting "role" this way is the same as "set local role", without a second trip.
    await tx.query(
      `select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`,
      [JSON.stringify({ ...user.claims, sub: user.id, role: 'authenticated' })],
    );
    return work(tx);
  });
}
