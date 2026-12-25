import 'server-only';
import {
  AGENT_PROVIDERS,
  PROVIDER_CATALOG,
  agentConnectionSchema,
  isVerifiedConnection,
  readinessSchema,
  type ProviderDefinition,
  type Readiness,
} from '@platform/contracts';
import { z } from 'zod';
import { webEnvironment } from './env';
import type { Session } from './session';

const TIMEOUT_MS = 4_000;

export interface ProviderCard {
  provider: ProviderDefinition;
  connected: boolean;
  /** Names of the agents registered for this provider. */
  agentNames: string[];
}

export interface AgentOverview {
  cards: ProviderCard[];
  /** False when live state could not be loaded. Cards then show as disconnected. */
  statusLoaded: boolean;
}

const connectionsResponse = z.object({ connections: z.array(agentConnectionSchema) });

async function loadConnections(accessToken: string) {
  const response = await fetch(`${webEnvironment().apiUrl}/v1/connections`, {
    headers: { authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`API answered ${response.status}`);
  return connectionsResponse.parse(await response.json()).connections;
}

export async function getAgentOverview(session: Session): Promise<AgentOverview> {
  let connections: Awaited<ReturnType<typeof loadConnections>> = [];
  let statusLoaded = true;
  if (session.state === 'signed_in') {
    try {
      connections = await loadConnections(session.accessToken);
    } catch (error) {
      console.error('Could not load agent connections', error);
      statusLoaded = false;
    }
  }
  return {
    statusLoaded,
    cards: AGENT_PROVIDERS.map((id) => {
      const own = connections.filter((connection) => connection.provider === id);
      return {
        provider: PROVIDER_CATALOG[id],
        connected: own.some(isVerifiedConnection),
        agentNames: own.map((connection) => connection.agentName),
      };
    }),
  };
}

export interface ServiceStatus {
  name: string;
  description: string;
  /** Null when the service did not answer. */
  readiness: Readiness | null;
}

async function loadReadiness(origin: string): Promise<Readiness | null> {
  try {
    const response = await fetch(`${origin}/health/ready`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // A 503 still carries a readiness body that says which dependency failed.
    return readinessSchema.parse(await response.json());
  } catch {
    return null;
  }
}

export async function getServiceStatuses(): Promise<ServiceStatus[]> {
  const { apiUrl, mcpUrl } = webEnvironment();
  const [api, mcp] = await Promise.all([loadReadiness(apiUrl), loadReadiness(mcpUrl)]);
  return [
    { name: 'API', description: 'Serves this dashboard and manages agents.', readiness: api },
    { name: 'MCP server', description: 'The address agents connect to.', readiness: mcp },
  ];
}
