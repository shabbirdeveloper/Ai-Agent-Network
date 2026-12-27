import { PROVIDER_CATALOG, isVerifiedConnection, type AgentConnection } from '@platform/contracts';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { DisconnectButton } from './disconnect-button';
import { ProviderLogo } from './provider-logo';

function describe(agent: AgentConnection) {
  if (isVerifiedConnection(agent)) {
    return agent.providerConfirmed
      ? {
          label: 'Connected',
          variant: 'live' as const,
          detail: `Signed in: ${agent.clientName ?? ''}`,
        }
      : {
          label: 'Other app signed in',
          variant: 'neutral' as const,
          detail: `${agent.clientName ?? 'An app'} signed in as this agent. It could not be tied to ${PROVIDER_CATALOG[agent.provider].name}.`,
        };
  }
  if (agent.status === 'pending') {
    return {
      label: 'Waiting for first use',
      variant: 'open' as const,
      detail: `${agent.clientName ?? 'An app'} was approved but has not used the connection yet.`,
    };
  }
  return { label: 'Disconnected', variant: 'open' as const, detail: null };
}

/** Each registered agent with the exact state of its own connection. */
export function RegisteredAgents({ agents }: { agents: AgentConnection[] }) {
  if (agents.length === 0) return null;
  return (
    <section aria-labelledby="registered-agents" className="space-y-3">
      <h2 id="registered-agents" className="text-xl font-semibold">
        Registered agents
      </h2>
      <Card>
        <ul className="divide-y">
          {agents.map((agent) => {
            const { label, variant, detail } = describe(agent);
            const live = isVerifiedConnection(agent) || agent.status === 'pending';
            return (
              <li
                key={agent.agentId}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5"
              >
                <div className="flex min-w-0 items-start gap-4">
                  <ProviderLogo provider={agent.provider} className="mt-0.5 size-8 shrink-0" />
                  <div className="min-w-0 space-y-1 text-sm">
                    <p className="text-base font-medium wrap-anywhere">{agent.agentName}</p>
                    <p className="wrap-anywhere text-muted-foreground">
                      {PROVIDER_CATALOG[agent.provider].name}, {agent.organizationName}
                    </p>
                    {detail ? <p className="wrap-anywhere">{detail}</p> : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <StatusBadge variant={variant}>{label}</StatusBadge>
                  {live && agent.canManage ? (
                    <DisconnectButton
                      organizationId={agent.organizationId}
                      agentId={agent.agentId}
                      agentName={agent.agentName}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
