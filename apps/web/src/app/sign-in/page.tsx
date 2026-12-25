import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { webEnvironment } from '@/lib/env';
import { createSupabaseClient } from '@/lib/supabase/server';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage() {
  const client = await createSupabaseClient();
  if (!client) redirect('/agents');
  const { data } = await client.auth.getClaims();
  if (data) redirect('/agents');

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-4 py-10">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-muted-foreground">Use your {webEnvironment().appName} account.</p>
      </div>
      <SignInForm />
    </main>
  );
}
