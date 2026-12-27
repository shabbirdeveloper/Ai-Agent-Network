import type { ProviderCard } from '@/lib/platform-api';
import { AgentCard } from './agent-card';
import { ConnectionLines } from './connection-lines';
import { HubPanel } from './hub-panel';

interface AgentHubProps {
  appName: string;
  appLogo: string | null;
  cards: ProviderCard[];
}

/** The hub on one side, one line per agent on the other. Rows share one height, so lines meet. */
export function AgentHub({ appName, appLogo, cards }: AgentHubProps) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:gap-0">
      <HubPanel
        appName={appName}
        appLogo={appLogo}
        connected={cards.filter((card) => card.connected).length}
        total={cards.length}
      />
      <ConnectionLines connected={cards.map((card) => card.connected)} />
      <ul className="relative grid min-w-0 flex-1 gap-4 lg:auto-rows-fr lg:gap-0">
        {cards.map((card) => (
          <li key={card.provider.id} className="flex min-w-0 lg:py-2.5">
            <AgentCard {...card} />
          </li>
        ))}
      </ul>
    </div>
  );
}
