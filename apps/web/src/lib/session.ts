import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { webEnvironment } from './env';
import { createSupabaseClient } from './supabase/server';

export type Session =
  | { state: 'signed_in'; email: string | null; accessToken: string }
  /** Development without Supabase. No account exists, so no account data is ever loaded. */
  | { state: 'preview' };

/**
 * Returns the current session or redirects to sign-in. Pages call this themselves rather than
 * relying on proxy.ts alone.
 */
export const requireSession = cache(async (): Promise<Session> => {
  const client = await createSupabaseClient();
  if (!client) {
    if (webEnvironment().appEnvironment !== 'development') {
      throw new Error('Supabase must be configured outside development');
    }
    return { state: 'preview' };
  }
  // getClaims verifies the token's signature. getSession alone would trust the cookie.
  const { data: verified } = await client.auth.getClaims();
  const { data: stored } = await client.auth.getSession();
  if (!verified || !stored.session) redirect('/sign-in');
  const { email } = verified.claims;
  return {
    state: 'signed_in',
    email: email ?? null,
    accessToken: stored.session.access_token,
  };
});
