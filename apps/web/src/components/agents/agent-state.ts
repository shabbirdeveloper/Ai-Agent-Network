import {
  PROVIDER_CATALOG,
  isProviderConnected,
  isVerifiedConnection,
  type AgentConnection,
} from '@platform/contracts';

interface AgentState {
  label: string;
  variant: 'neutral' | 'open' | 'live';
  detail: string | null;
}

/** The exact state of one agent's own connection, in words. */
export function agentState(agent: AgentConnection): AgentState {
  if (isProviderConnected(agent)) {
    return { label: 'Connected', variant: 'live', detail: `Signed in: ${agent.clientName ?? ''}` };
  }
  if (isVerifiedConnection(agent)) {
    return {
      label: 'Other app signed in',
      variant: 'neutral',
      detail: `${agent.clientName ?? 'An app'} signed in as this agent. It could not be tied to ${PROVIDER_CATALOG[agent.provider].name}.`,
    };
  }
  if (agent.status === 'pending') {
    return {
      label: 'Waiting for first use',
      variant: 'open',
      detail: `${agent.clientName ?? 'An app'} was approved but has not used the connection yet.`,
    };
  }
  return { label: 'Disconnected', variant: 'open', detail: null };
}
