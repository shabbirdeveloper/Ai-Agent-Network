import { isProviderConnected } from '@platform/contracts';
import { ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { LocalTime } from '@/components/connections/local-time';
import { StatusBadge } from '@/components/ui/status-badge';
import { INTEGRATION_PATHS } from '@/lib/integration-guides';
import type { ProviderAgent, ProviderCard } from '@/lib/platform-api';
import { agentState } from './agent-state';
import { ProviderLogo } from './provider-logo';

/** The rest are one step away, on the provider's own page. */
const SHOWN = 3;

function ConnectionBadge({
  connected,
  verifiedByToken,
}: Pick<ProviderCard, 'connected' | 'verifiedByToken'>) {
  if (connected) return <StatusBadge variant="live">Connected</StatusBadge>;
  if (verifiedByToken) return <StatusBadge variant="neutral">Verified by token</StatusBadge>;
  return <StatusBadge variant="open">Disconnected</StatusBadge>;
}

function AgentRow({ path, agent }: { path: string; agent: ProviderAgent }) {
  const { connection, lastActivityAt } = agent;
  const live = isProviderConnected(connection);
  return (
    <li>
      <Link
        href={`${path}/${connection.organizationId}/${connection.agentId}`}
        className="group flex min-h-12 items-center justify-between gap-4 rounded-lg px-3 py-2 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="min-w-0">
          <span className="block font-semibold wrap-anywhere">{connection.agentName}</span>
          <span className="block text-sm text-muted-foreground">
            {live ? null : agentState(connection).label}
            {live && lastActivityAt ? (
              <>
                Last activity <LocalTime at={lastActivityAt} />
              </>
            ) : null}
            {live && lastActivityAt === null ? 'No activity yet' : null}
          </span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:text-primary motion-safe:group-hover:translate-x-0.5"
        />
      </Link>
    </li>
  );
}

export function AgentCard({ provider, connected, verifiedByToken, agents }: ProviderCard) {
  const titleId = `agent-${provider.id}`;
  const path = INTEGRATION_PATHS[provider.id];
  const more = agents.length - SHOWN;
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="@container min-w-0 flex-1 rounded-3xl bg-card text-card-foreground shadow-lifted"
    >
      <div className="flex h-full flex-col gap-3 p-4 @2xl:flex-row @2xl:items-center @2xl:gap-6 @2xl:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 @2xl:w-72 @2xl:shrink-0">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-background">
            <ProviderLogo provider={provider.id} className="size-8" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-xl leading-tight font-bold">
              {provider.name}
            </h2>
            <p className="text-sm text-muted-foreground">{provider.vendor}</p>
          </div>
          <div className="@2xl:w-full">
            <ConnectionBadge connected={connected} verifiedByToken={verifiedByToken} />
          </div>
        </div>
        <div className="min-w-0 flex-1 border-t pt-3 @2xl:border-t-0 @2xl:border-l @2xl:py-1 @2xl:pl-4">
          {agents.length > 0 ? (
            <ul>
              {agents.slice(0, SHOWN).map((agent) => (
                <AgentRow key={agent.connection.agentId} path={path} agent={agent} />
              ))}
            </ul>
          ) : (
            <Link
              href={path}
              className="flex min-h-12 items-center gap-3 rounded-lg px-3 py-2 font-semibold text-primary transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Plus aria-hidden="true" className="size-5 shrink-0" />
              Set up {provider.name}
            </Link>
          )}
          {more > 0 ? (
            <Link
              href={path}
              className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            >
              See {more} more
            </Link>
          ) : null}
          {verifiedByToken && !connected ? (
            <p className="px-3 pt-1 text-sm">
              A client with this agent’s access token completed a test call. A token does not prove
              that the client is {provider.name}.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
