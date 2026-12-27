import 'server-only';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { describeFailure } from './api-client';
import { requireSession } from './session';

export interface FormState {
  error: string | null;
}

export const agentReference = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
export const MISSING_AGENT = 'That agent does not exist.';

/** Runs a change as the signed-in person and turns a failure into a message for the form. */
export async function attempt<T>(
  work: (accessToken: string) => Promise<T>,
): Promise<{ error: null; value: T } | { error: string }> {
  const session = await requireSession();
  if (session.state !== 'signed_in') return { error: 'Sign in first.' };
  try {
    const value = await work(session.accessToken);
    revalidatePath('/', 'layout');
    return { error: null, value };
  } catch (error) {
    return { error: describeFailure(error) };
  }
}
