import 'server-only';
import {
  agentGrantSchema,
  connectionDecisionSchema,
  connectionRequestSchema,
  organizationSchema,
  type ConnectionRequest,
  type CreateAgentInput,
  type Organization,
} from '@platform/contracts';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { callApi } from './api-client';

const organizationsResponse = z.object({ organizations: z.array(organizationSchema) });
const grantsResponse = z.object({ grants: z.array(agentGrantSchema) });
const anything = z.unknown();

/** Organizations in which the person may register and connect agents. */
export async function loadManagedOrganizations(accessToken: string): Promise<Organization[]> {
  const { organizations } = await callApi(
    accessToken,
    organizationsResponse,
    'GET',
    '/organizations',
  );
  return organizations.filter(({ role }) => role === 'owner' || role === 'admin');
}

/** Slugs are unique across the platform, so a short random ending avoids clashes. */
export function slugFor(name: string): string {
  const base = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 36)
    .replace(/^-+|-+$/g, '');
  return `${base || 'organization'}-${randomBytes(4).toString('hex')}`;
}

export const createOrganization = (accessToken: string, name: string) =>
  callApi(accessToken, anything, 'POST', '/organizations', { name, slug: slugFor(name) });

export const registerAgent = (
  accessToken: string,
  organizationId: string,
  input: CreateAgentInput,
) => callApi(accessToken, anything, 'POST', `/organizations/${organizationId}/agents`, input);

/** Ends every live connection of an agent. */
export async function disconnectAgent(
  accessToken: string,
  organizationId: string,
  agentId: string,
): Promise<void> {
  const path = `/organizations/${organizationId}/agents/${agentId}/grants`;
  const { grants } = await callApi(accessToken, grantsResponse, 'GET', path);
  for (const grant of grants.filter(({ revokedAt }) => revokedAt === null)) {
    await callApi(accessToken, anything, 'DELETE', `${path}/${grant.id}`);
  }
}

export const checkConnectionRequest = (
  accessToken: string,
  query: string,
): Promise<ConnectionRequest> =>
  callApi(accessToken, connectionRequestSchema, 'POST', '/connection-requests/check', { query });

/** Records the decision and returns the address that carries it back to the app. */
export async function decideConnectionRequest(accessToken: string, body: unknown): Promise<string> {
  const { redirectTo } = await callApi(
    accessToken,
    connectionDecisionSchema,
    'POST',
    '/connection-requests/decide',
    body,
  );
  return redirectTo;
}
