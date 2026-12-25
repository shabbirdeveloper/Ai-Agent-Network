'use server';

import {
  agentScopeSchema,
  createTaskSchema,
  postMessageSchema,
  renameAgentSchema,
} from '@platform/contracts';
import { MUSE_ALWAYS, issueMuseCredentialSchema } from '@platform/muse';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { describeFailure } from '@/lib/api-client';
import type { AgentReference } from '@/lib/connections';
import {
  createTask,
  disconnectAgent,
  postMessage,
  registerMuse,
  renameAgent,
  replaceMuseCredential,
} from '@/lib/muse';
import { requireSession } from '@/lib/session';

export interface FormState {
  error: string | null;
}

export interface TokenState extends FormState {
  /** Present once, in the answer to the request that created it. */
  token: string | null;
}

const agentReference = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const registerForm = renameAgentSchema.extend({ organizationId: z.uuid() });
const NAME_ERROR = 'Enter a name of up to 80 characters.';
const MISSING = 'That agent does not exist.';

async function attempt<T>(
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

/** Runs a change to one agent whose other fields have been checked. */
async function change(
  form: FormData,
  work: (accessToken: string, agent: AgentReference) => Promise<unknown>,
): Promise<FormState> {
  const agent = agentReference.safeParse(Object.fromEntries(form));
  if (!agent.success) return { error: MISSING };
  const { error } = await attempt((accessToken) => work(accessToken, agent.data));
  return { error };
}

export async function registerMuseAction(_previous: FormState, form: FormData): Promise<FormState> {
  // Picked one by one, because a form sent before the page's script runs has extra fields.
  const input = registerForm.safeParse({
    organizationId: form.get('organizationId'),
    displayName: form.get('displayName'),
  });
  if (!input.success) return { error: NAME_ERROR };
  const { organizationId, displayName } = input.data;
  const result = await attempt((token) => registerMuse(token, organizationId, displayName));
  if (result.error !== null) return { error: result.error };
  redirect(`/integrations/muse/${organizationId}/${result.value.agentId}`);
}

export async function renameMuseAction(_previous: FormState, form: FormData): Promise<FormState> {
  const input = renameAgentSchema.safeParse({ displayName: form.get('displayName') });
  if (!input.success) return { error: NAME_ERROR };
  return change(form, (token, agent) => renameAgent(token, agent, input.data.displayName));
}

export async function disconnectMuseAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  return change(form, disconnectAgent);
}

export async function issueMuseCredentialAction(
  _previous: TokenState,
  form: FormData,
): Promise<TokenState> {
  const agent = agentReference.safeParse(Object.fromEntries(form));
  if (!agent.success) return { token: null, error: MISSING };
  const scopes = z.array(agentScopeSchema).safeParse(form.getAll('scopes'));
  const always: readonly string[] = MUSE_ALWAYS;
  const input = issueMuseCredentialSchema.safeParse({
    choices:
      form.get('keepPermissions') === 'yes'
        ? null
        : scopes.data?.filter((scope) => !always.includes(scope)),
    expiresInDays: Number(form.get('expiresInDays')),
  });
  if (!input.success) return { token: null, error: 'Enter a lifetime of 1 to 90 days.' };
  const result = await attempt((token) => replaceMuseCredential(token, agent.data, input.data));
  return result.error === null
    ? { error: null, token: result.value }
    : { error: result.error, token: null };
}

export async function postMessageAction(_previous: FormState, form: FormData): Promise<FormState> {
  const input = postMessageSchema.safeParse({ body: form.get('body') });
  if (!input.success) return { error: 'Write a message of up to 8,000 characters.' };
  return change(form, (token, agent) => postMessage(token, agent, input.data.body));
}

export async function createTaskAction(_previous: FormState, form: FormData): Promise<FormState> {
  const description = form.get('description');
  const input = createTaskSchema.safeParse({
    title: form.get('title'),
    description: typeof description === 'string' && description.trim() ? description : null,
  });
  if (!input.success) return { error: 'Enter a title of up to 200 characters.' };
  return change(form, (token, agent) => createTask(token, agent, input.data));
}
