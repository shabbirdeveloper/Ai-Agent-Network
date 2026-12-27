'use server';

import {
  AGENT_SCOPES,
  MAX_CREDENTIAL_LIFETIME_DAYS,
  REQUIRED_SCOPE,
  agentScopeSchema,
  type AgentScope,
} from '@platform/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { describeFailure } from '@/lib/api-client';
import {
  decideApproval,
  issueCredential,
  revokeAccess,
  testEndpoint,
  type EndpointCheck,
} from '@/lib/connections';
import { requireSession } from '@/lib/session';

export interface ActionState {
  error: string | null;
}

export interface IssueState extends ActionState {
  /** Present once, in the answer to the request that created it. */
  token: string | null;
}

const agentReference = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const credentialForm = agentReference.extend({
  name: z.string().trim().min(1).max(80),
  expiresInDays: z.coerce.number().int().min(1).max(MAX_CREDENTIAL_LIFETIME_DAYS),
  scopes: z.array(agentScopeSchema).max(AGENT_SCOPES.length),
});
const revokeForm = agentReference.extend({
  kind: z.enum(['credentials', 'grants']),
  id: z.uuid(),
});
const approvalForm = z.object({
  organizationId: z.uuid(),
  requestId: z.uuid(),
  decision: z.enum(['approve', 'deny']),
});

async function attempt<T>(
  work: (accessToken: string) => Promise<T>,
): Promise<{ error: null; value: T } | { error: string }> {
  const session = await requireSession();
  if (session.state !== 'signed_in') return { error: 'Sign in first.' };
  try {
    const value = await work(session.accessToken);
    revalidatePath('/connections', 'layout');
    return { error: null, value };
  } catch (error) {
    return { error: describeFailure(error) };
  }
}

export async function issueCredentialAction(
  _previous: IssueState,
  form: FormData,
): Promise<IssueState> {
  const input = credentialForm.safeParse({
    ...Object.fromEntries(form),
    scopes: form.getAll('scopes'),
  });
  if (!input.success) {
    return {
      token: null,
      error: `Enter a name and a lifetime of 1 to ${MAX_CREDENTIAL_LIFETIME_DAYS} days.`,
    };
  }
  const { organizationId, agentId, scopes, ...details } = input.data;
  const result = await attempt((accessToken) =>
    issueCredential(
      accessToken,
      { organizationId, agentId },
      { ...details, scopes: [...new Set<AgentScope>([REQUIRED_SCOPE, ...scopes])] },
    ),
  );
  return result.error === null
    ? { error: null, token: result.value }
    : { error: result.error, token: null };
}

export async function revokeAccessAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const input = revokeForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: 'That access does not exist.' };
  const { kind, id, ...agent } = input.data;
  const { error } = await attempt((accessToken) => revokeAccess(accessToken, agent, kind, id));
  return { error };
}

export async function decideApprovalAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const input = approvalForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: 'That request does not exist.' };
  const { organizationId, requestId, decision } = input.data;
  const { error } = await attempt((accessToken) =>
    decideApproval(accessToken, organizationId, requestId, decision),
  );
  return { error };
}

export async function testEndpointAction(): Promise<EndpointCheck[]> {
  await requireSession();
  return testEndpoint();
}
