'use server';

import { createAgentSchema } from '@platform/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createOrganization, disconnectAgent, registerAgent } from '@/lib/agent-management';
import { describeFailure } from '@/lib/api-client';
import { requireSession } from '@/lib/session';

export interface FormState {
  error: string | null;
}

const organizationForm = z.object({ name: z.string().trim().min(1).max(120) });
const agentForm = createAgentSchema.extend({ organizationId: z.uuid() });
const agentReference = z.object({ organizationId: z.uuid(), agentId: z.uuid() });

async function run(work: (accessToken: string) => Promise<unknown>): Promise<FormState> {
  const session = await requireSession();
  if (session.state !== 'signed_in') return { error: 'Sign in first.' };
  try {
    await work(session.accessToken);
  } catch (error) {
    return { error: describeFailure(error) };
  }
  revalidatePath('/', 'layout');
  return { error: null };
}

export async function createOrganizationAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const input = organizationForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: 'Enter a name of up to 120 characters.' };
  return run((token) => createOrganization(token, input.data.name));
}

export async function registerAgentAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const input = agentForm.safeParse({
    organizationId: form.get('organizationId'),
    provider: form.get('provider'),
    displayName: form.get('displayName'),
  });
  if (!input.success) return { error: 'Choose an agent and enter a name of up to 80 characters.' };
  const { organizationId, ...agent } = input.data;
  return run((token) => registerAgent(token, organizationId, agent));
}

export async function disconnectAgentAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const input = agentReference.safeParse({
    organizationId: form.get('organizationId'),
    agentId: form.get('agentId'),
  });
  if (!input.success) return { error: 'That agent does not exist.' };
  return run((token) => disconnectAgent(token, input.data.organizationId, input.data.agentId));
}
