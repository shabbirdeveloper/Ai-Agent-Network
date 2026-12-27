import 'server-only';
import {
  agentConnectionSchema,
  agentExchangeSchema,
  connectionStepSchema,
  type AgentConnection,
  type AgentExchange,
  type AgentProvider,
  type ConnectionStep,
  type CreateTaskInput,
} from '@platform/contracts';
import { z } from 'zod';
import { callApi } from './api-client';
import { agentPath, type AgentReference } from './connections';

const anything = z.unknown();
const stepsResponse = z.object({ steps: z.array(connectionStepSchema) });
const createdAgentResponse = z.object({ agent: z.object({ id: z.uuid() }) });
const connectionsResponse = z.object({ connections: z.array(agentConnectionSchema) });

export async function registerProviderAgent(
  accessToken: string,
  provider: AgentProvider,
  organizationId: string,
  displayName: string,
): Promise<AgentReference> {
  const { agent } = await callApi(
    accessToken,
    createdAgentResponse,
    'POST',
    `/organizations/${organizationId}/agents`,
    { provider, displayName },
  );
  return { organizationId, agentId: agent.id };
}

/** Which app is signed in as each agent, and whether it belongs to the agent's provider. */
export const loadAgentConnections = async (accessToken: string): Promise<AgentConnection[]> =>
  (await callApi(accessToken, connectionsResponse, 'GET', '/connections')).connections;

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
