import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { webEnvironment } from '../env';

/** A Supabase client for the current request, or null when Supabase is not configured. */
export async function createSupabaseClient() {
  const { supabase, sessionCookie } = webEnvironment();
  if (!supabase) return null;
  const cookieStore = await cookies();
  return createServerClient(supabase.url, supabase.publishableKey, {
    cookieOptions: sessionCookie,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot write cookies. proxy.ts has already refreshed the session.
        }
      },
    },
  });
}
