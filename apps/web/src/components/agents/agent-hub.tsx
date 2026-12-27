import type { ProviderCard } from '@/lib/platform-api';
import { AgentCard } from './agent-card';
import { ConnectionLine } from './connection-line';
import { HubPanel } from './hub-panel';

interface AgentHubProps {
  appName: string;
  appLogo: string | null;
  cards: ProviderCard[];
}

/** The hub on one side, one line per agent on the other. */
export function AgentHub({ appName, appLogo, cards }: AgentHubProps) {
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:gap-0">
      <HubPanel
        appName={appName}
        appLogo={appLogo}
        connected={cards.filter((card) => card.connected).length}
        total={cards.length}
      />
      <ul className="flex min-w-0 flex-1 flex-col gap-5">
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
