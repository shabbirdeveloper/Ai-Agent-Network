'use server';

import {
  agentProviderSchema,
  createTaskSchema,
  postMessageSchema,
  renameAgentSchema,
} from '@platform/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { MISSING_AGENT, agentReference, attempt, type FormState } from '@/lib/attempt';
import type { AgentReference } from '@/lib/connections';
import { INTEGRATION_PATHS } from '@/lib/integration-guides';
import {
  createTask,
  disconnectAgent,
  postMessage,
  registerProviderAgent,
  renameAgent,
} from '@/lib/integrations';

const registerForm = renameAgentSchema.extend({
  provider: agentProviderSchema,
  organizationId: z.uuid(),
});
const NAME_ERROR = 'Enter a name of up to 80 characters.';

/** Runs a change to one agent whose other fields have been checked. */
async function change(
  form: FormData,
  work: (accessToken: string, agent: AgentReference) => Promise<unknown>,
): Promise<FormState> {
  const agent = agentReference.safeParse(Object.fromEntries(form));
  if (!agent.success) return { error: MISSING_AGENT };
  const { error } = await attempt((accessToken) => work(accessToken, agent.data));
  return { error };
}

export async function registerAgentAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  // Picked one by one, because a form sent before the page's script runs has extra fields.
  const input = registerForm.safeParse({
    provider: form.get('provider'),
    organizationId: form.get('organizationId'),
    displayName: form.get('displayName'),
  });
  if (!input.success) return { error: NAME_ERROR };
  const { provider, organizationId, displayName } = input.data;
  const result = await attempt((token) =>
    registerProviderAgent(token, provider, organizationId, displayName),
  );
  if (result.error !== null) return { error: result.error };
  redirect(`${INTEGRATION_PATHS[provider]}/${organizationId}/${result.value.agentId}`);
}

export async function renameAgentAction(_previous: FormState, form: FormData): Promise<FormState> {
  const input = renameAgentSchema.safeParse({ displayName: form.get('displayName') });
  if (!input.success) return { error: NAME_ERROR };
  return change(form, (token, agent) => renameAgent(token, agent, input.data.displayName));
}

export async function disconnectAgentAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  return change(form, disconnectAgent);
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
