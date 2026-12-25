import type { ProviderCard } from '@/lib/platform-api';
import { AgentCard } from './agent-card';
import { ConnectionLine } from './connection-line';

/** The hub on one side, one line per agent on the other. */
export function AgentHub({ appName, cards }: { appName: string; cards: ProviderCard[] }) {
  const connected = cards.filter((card) => card.connected).length;
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:gap-0">
      <div className="flex flex-col justify-center rounded-lg bg-hub p-5 text-hub-foreground lg:w-52 lg:shrink-0">
        <p className="text-lg leading-tight font-semibold wrap-anywhere">{appName}</p>
        <p className="mt-1 text-sm text-hub-muted">
          {connected} of {cards.length} connected
        </p>
      </div>
      <ul className="flex min-w-0 flex-1 flex-col gap-4">
        {cards.map((card) => (
          <li key={card.provider.id} className="flex items-center">
            <ConnectionLine connected={card.connected} />
            <AgentCard {...card} />
          </li>
        ))}
      </ul>
    </div>
  );
}
