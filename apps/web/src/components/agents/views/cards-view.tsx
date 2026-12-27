import type { AgentProvider } from '@platform/contracts';
import type { ProviderView } from '@/lib/provider-views';
import { cn } from '@/lib/utils';
import { WaveArt } from './line-art';
import {
  AgentChips,
  ConnectedCount,
  DocsLink,
  Facts,
  LogoTile,
  StatusPill,
  TokenNote,
} from './parts';

const TINT: Readonly<Record<AgentProvider, { banner: string; button: string }>> = {
  meta_muse: {
    banner: 'from-[#eaf5ff] to-[#8fc1ff]',
    button: 'bg-[#eaf2ff] text-[#1a4fb8] hover:bg-[#dbe8ff]',
  },
  anthropic_claude_duet: {
    banner: 'from-[#fff2e6] to-[#ffb88f]',
    button: 'bg-[#fff0e6] text-[#96390f] hover:bg-[#ffe4d3]',
  },
  openai_chatgpt_dots: {
    banner: 'from-[#effaf4] to-[#86d6b3]',
    button: 'bg-[#e2f6ec] text-[#0b5b45] hover:bg-[#d1f0e0]',
  },
};

export function CardsView({ views }: { views: ProviderView[] }) {
  return (
    <div className="space-y-8 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold tracking-tight md:text-5xl">Agent connections</h1>
        <ConnectedCount views={views} className="text-line-live-text" />
      </div>
      <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {views.map((view) => (
          <li
            key={view.id}
            className="flex flex-col overflow-hidden rounded-3xl border bg-card shadow-raised"
          >
            <div className={cn('h-36 bg-linear-to-br', TINT[view.id].banner)}>
              <WaveArt provider={view.id} className="size-full" />
            </div>
            <div
              role="group"
              aria-labelledby={`agent-${view.id}`}
              className="flex flex-1 flex-col gap-5 px-6 pb-6 xl:px-7 xl:pb-7"
            >
              <div className="flex items-end justify-between gap-3">
                <LogoTile view={view} className="-mt-10 size-20 rounded-3xl p-4" />
                <StatusPill status={view.status} className="mt-4" />
              </div>
              <div>
                <h2 id={`agent-${view.id}`} className="text-2xl leading-tight font-bold">
                  {view.name}
                </h2>
                <p className="text-muted-foreground">{view.vendor}</p>
              </div>
              <AgentChips view={view} />
              <TokenNote view={view} />
              <Facts view={view} className="border-t pt-5" />
              <DocsLink view={view} className={cn('mt-auto', TINT[view.id].button)} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
