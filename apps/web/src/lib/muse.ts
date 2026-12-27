import 'server-only';
import { issuedCredentialSchema } from '@platform/contracts';
import {
  museOAuthDetailsSchema,
  type IssueMuseCredentialInput,
  type MuseOAuthDetails,
} from '@platform/muse';
import { callApi } from './api-client';
import type { AgentReference } from './connections';

const tokenResponse = issuedCredentialSchema.pick({ token: true });

export const loadMuseOAuthDetails = (accessToken: string): Promise<MuseOAuthDetails> =>
  callApi(accessToken, museOAuthDetailsSchema, 'GET', '/integrations/muse');

/** Returns the token once. Every earlier token of the agent stops working. */
export async function replaceMuseCredential(
  accessToken: string,
  { organizationId, agentId }: AgentReference,
  input: IssueMuseCredentialInput,
): Promise<string> {
  const path = `/organizations/${organizationId}/integrations/muse/${agentId}/credential`;
  return (await callApi(accessToken, tokenResponse, 'POST', path, input)).token;
}
