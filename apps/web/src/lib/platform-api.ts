import 'server-only';
import {
  AGENT_PROVIDERS,
  PROVIDER_CATALOG,
  agentConnectionSchema,
  agentLinkSchema,
  isProviderConnected,
  isVerifiedConnection,
  readinessSchema,
  type AgentConnection,
  type AgentLink,
  type ProviderDefinition,
  type Readiness,
} from '@platform/contracts';
import { isRealConnection, MUSE_PROVIDER } from '@platform/muse';
import { z } from 'zod';
import { callApi } from './api-client';
import { webEnvironment } from './env';
import type { Session } from './session';

const TIMEOUT_MS = 4_000;

export interface ProviderCard {
  provider: ProviderDefinition;
  connected: boolean;
  /** Someone with this agent's access token completed a ping. No provider vouched for it. */
  verifiedByToken: boolean;
  /** Names of the agents registered for this provider. */
  agentNames: string[];
}

export interface AgentOverview {
  cards: ProviderCard[];
  /** Every registered agent the person can see. */
  agents: AgentConnection[];
  /** False when live state could not be loaded. Cards then show as disconnected. */
  statusLoaded: boolean;
}

const connectionsResponse = z.object({ connections: z.array(agentConnectionSchema) });

const linksResponse = z.object({ links: z.array(agentLinkSchema) });

async function loadConnections(accessToken: string) {
  return (await callApi(accessToken, connectionsResponse, 'GET', '/connections')).connections;
}

/** Agents of the Muse integration with a real connection. Only extra information. */
async function loadMuseLinks(accessToken: string) {
  try {
    const { links } = await callApi(accessToken, linksResponse, 'GET', '/agent-links');
    return links.filter((link) => link.provider === MUSE_PROVIDER && isRealConnection(link));
  } catch (error) {
    console.error('Could not load agent links', error);
    return [];
  }
}

export async function getAgentOverview(session: Session): Promise<AgentOverview> {
  let connections: Awaited<ReturnType<typeof loadConnections>> = [];
  let tokenVerified: AgentLink[] = [];
  let statusLoaded = true;
  if (session.state === 'signed_in') {
    try {
      let museLinks: AgentLink[];
      [connections, museLinks] = await Promise.all([
        loadConnections(session.accessToken),
        loadMuseLinks(session.accessToken),
      ]);
      const signedIn = new Set(connections.filter(isVerifiedConnection).map((c) => c.agentId));
      // Without a sign-in, only the agent's access token can have made the connection.
      tokenVerified = museLinks.filter(({ agentId }) => !signedIn.has(agentId));
    } catch (error) {
      console.error('Could not load agent connections', error);
      statusLoaded = false;
    }
  }
  return {
    statusLoaded,
    agents: connections,
    cards: AGENT_PROVIDERS.map((id) => {
      const own = connections.filter((connection) => connection.provider === id);
      return {
        provider: PROVIDER_CATALOG[id],
        connected: own.some(isProviderConnected),
        verifiedByToken: tokenVerified.some((link) => link.provider === id),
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

export const getMcpReadiness = () => loadReadiness(webEnvironment().mcpUrl);

export async function getServiceStatuses(): Promise<ServiceStatus[]> {
  const { apiUrl } = webEnvironment();
  const [api, mcp] = await Promise.all([loadReadiness(apiUrl), getMcpReadiness()]);
  return [
    { name: 'API', description: 'Serves this dashboard and manages agents.', readiness: api },
    { name: 'MCP server', description: 'The address agents connect to.', readiness: mcp },
  ];
}
