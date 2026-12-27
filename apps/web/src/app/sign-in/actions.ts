'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { connectReturnPath } from '@/lib/return-path';
import { createSupabaseClient } from '@/lib/supabase/server';

export interface SignInState {
  error: string | null;
  email: string;
}

const credentials = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});

export async function signIn(_previous: SignInState, form: FormData): Promise<SignInState> {
  const rawEmail = form.get('email');
  const email = typeof rawEmail === 'string' ? rawEmail.trim().slice(0, 254) : '';
  const input = credentials.safeParse({ email, password: form.get('password') });
  if (!input.success) return { error: 'Enter your email address and password.', email };

  const client = await createSupabaseClient();
  if (!client) return { error: 'Sign-in is not set up on this server.', email };

  const { error } = await client.auth.signInWithPassword(input.data);
  if (error) {
    // One message for every rejected attempt, so that it does not reveal which accounts exist.
    const rejected = error.status !== undefined && error.status >= 400 && error.status < 500;
    return {
      error:
        error.status === 429
          ? 'Too many attempts. Wait a minute, then try again.'
          : rejected
            ? 'That email address and password do not match an account.'
            : 'Sign-in is not responding. Try again shortly.',
      email,
    };
  }
  redirect(connectReturnPath(form.get('next')) ?? '/agents');
}

export async function signOut(): Promise<void> {
  const client = await createSupabaseClient();
  await client?.auth.signOut({ scope: 'local' });
  redirect('/sign-in');
}
