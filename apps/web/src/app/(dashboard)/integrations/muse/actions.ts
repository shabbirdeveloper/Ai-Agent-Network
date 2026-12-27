'use server';

import { agentScopeSchema } from '@platform/contracts';
import { MUSE_ALWAYS, issueMuseCredentialSchema } from '@platform/muse';
import { z } from 'zod';
import { MISSING_AGENT, agentReference, attempt, type FormState } from '@/lib/attempt';
import { replaceMuseCredential } from '@/lib/muse';

export interface TokenState extends FormState {
  /** Present once, in the answer to the request that created it. */
  token: string | null;
}

export async function issueMuseCredentialAction(
  _previous: TokenState,
  form: FormData,
): Promise<TokenState> {
  const agent = agentReference.safeParse(Object.fromEntries(form));
  if (!agent.success) return { token: null, error: MISSING_AGENT };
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
