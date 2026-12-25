'use server';

import { REQUIRED_SCOPE, agentScopeSchema } from '@platform/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { decideConnectionRequest } from '@/lib/agent-management';
import { describeFailure } from '@/lib/api-client';
import { requireSession } from '@/lib/session';

export interface DecisionState {
  error: string | null;
}

const reference = z
  .string()
  .transform((value) => value.split(':'))
  .pipe(z.tuple([z.uuid(), z.uuid()]));
const chosenScopes = z.array(agentScopeSchema);

export async function decide(_previous: DecisionState, form: FormData): Promise<DecisionState> {
  const session = await requireSession();
  if (session.state !== 'signed_in') return { error: 'Sign in first.' };

  const query = form.get('query');
  let body: object = { query, decision: 'deny' };
  if (form.get('decision') === 'approve') {
    const agent = reference.safeParse(form.get('agent'));
    if (!agent.success) return { error: 'Choose which agent this app is.' };
    const chosen = chosenScopes.safeParse(form.getAll('scopes'));
    if (!chosen.success) return { error: 'Choose permissions from the list.' };
    const [organizationId, agentId] = agent.data;
    const scopes = [...new Set([REQUIRED_SCOPE, ...chosen.data])];
    body = { query, decision: 'approve', organizationId, agentId, scopes };
  }

  let redirectTo: string;
  try {
    redirectTo = await decideConnectionRequest(session.accessToken, body);
  } catch (error) {
    return { error: describeFailure(error) };
  }
  // The API returns only addresses that the app registered.
  redirect(redirectTo);
}
