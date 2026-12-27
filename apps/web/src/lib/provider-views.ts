import { isProviderConnected, openQuestionFor, type AgentProvider } from '@platform/contracts';
import { agentState } from '@/components/agents/agent-state';
import { INTEGRATION_PATHS } from './integration-guides';
import type { ProviderCard } from './platform-api';

export interface AgentView {
  id: string;
  name: string;
  /** Its own page. */
  href: string;
  connected: boolean;
  state: string;
  /** Null when it never did anything, undefined when that is not known. */
  lastActivityAt: string | null | undefined;
}

/** Everything the views of the Agents page show about one provider, as plain data. */
export interface ProviderView {
  id: AgentProvider;
  name: string;
  vendor: string;
  path: string;
  connected: boolean;
  status: { label: string; variant: 'live' | 'neutral' | 'open' };
  /** Set when only a token was used, which proves less than a sign-in. */
  tokenNote: string | null;
  documentedSupport: string;
  openQuestion: string;
  documentationUrl: string;
  agents: AgentView[];
}

function statusOf({ connected, verifiedByToken }: ProviderCard): ProviderView['status'] {
  if (connected) return { label: 'Connected', variant: 'live' };
  if (verifiedByToken) return { label: 'Verified by token', variant: 'neutral' };
  return { label: 'Disconnected', variant: 'open' };
}

export function providerView(card: ProviderCard): ProviderView {
  const { provider, connected, verifiedByToken, agents } = card;
  const path = INTEGRATION_PATHS[provider.id];
  return {
    id: provider.id,
    name: provider.name,
    vendor: provider.vendor,
    path,
    connected,
    status: statusOf(card),
    tokenNote:
      verifiedByToken && !connected
        ? `A client with this agent’s access token completed a test call. A token does not prove that the client is ${provider.name}.`
        : null,
    documentedSupport: provider.documentedSupport,
    openQuestion: openQuestionFor(provider, connected),
    documentationUrl: provider.documentationUrl,
    agents: agents.map(({ connection, lastActivityAt }) => ({
      id: connection.agentId,
      name: connection.agentName,
      href: `${path}/${connection.organizationId}/${connection.agentId}`,
      connected: isProviderConnected(connection),
      state: agentState(connection).label,
      lastActivityAt,
    })),
  };
}
