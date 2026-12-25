import 'server-only';
import {
  agentExchangeSchema,
  connectionStepSchema,
  issuedCredentialSchema,
  type AgentExchange,
  type ConnectionStep,
  type CreateTaskInput,
} from '@platform/contracts';
import {
  MUSE_PROVIDER,
  museOAuthDetailsSchema,
  type IssueMuseCredentialInput,
  type MuseOAuthDetails,
} from '@platform/muse';
import { z } from 'zod';
import { callApi } from './api-client';
import { agentPath, type AgentReference } from './connections';

const anything = z.unknown();
const stepsResponse = z.object({ steps: z.array(connectionStepSchema) });
const createdAgentResponse = z.object({ agent: z.object({ id: z.uuid() }) });
const tokenResponse = issuedCredentialSchema.pick({ token: true });

export async function registerMuse(
  accessToken: string,
  organizationId: string,
  displayName: string,
): Promise<AgentReference> {
  const { agent } = await callApi(
    accessToken,
    createdAgentResponse,
    'POST',
    `/organizations/${organizationId}/agents`,
    { provider: MUSE_PROVIDER, displayName },
  );
  return { organizationId, agentId: agent.id };
}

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

export const renameAgent = (accessToken: string, agent: AgentReference, displayName: string) =>
  callApi(accessToken, anything, 'PATCH', agentPath(agent), { displayName });

export const disconnectAgent = (accessToken: string, agent: AgentReference) =>
  callApi(accessToken, anything, 'POST', `${agentPath(agent)}/disconnect`);

export async function loadConnectionSteps(
  accessToken: string,
  agent: AgentReference,
): Promise<ConnectionStep[]> {
  const path = `${agentPath(agent)}/connection-steps`;
  return (await callApi(accessToken, stepsResponse, 'GET', path)).steps;
}

export const loadExchange = (accessToken: string, agent: AgentReference): Promise<AgentExchange> =>
  callApi(accessToken, agentExchangeSchema, 'GET', `${agentPath(agent)}/exchange`);

export const postMessage = (accessToken: string, agent: AgentReference, body: string) =>
  callApi(accessToken, anything, 'POST', `${agentPath(agent)}/messages`, { body });

export const createTask = (accessToken: string, agent: AgentReference, task: CreateTaskInput) =>
  callApi(accessToken, anything, 'POST', `${agentPath(agent)}/tasks`, task);
