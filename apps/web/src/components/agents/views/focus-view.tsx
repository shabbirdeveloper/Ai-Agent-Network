'use client';

import type { AgentProvider } from '@platform/contracts';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ProviderView } from '@/lib/provider-views';
import { cn } from '@/lib/utils';
import { CoilArt } from './line-art';
import {
  AgentChips,
  DocsLink,
  Facts,
  LastActivity,
  LogoTile,
  StatusPill,
  TokenNote,
} from './parts';

const TINT: Readonly<Record<AgentProvider, string>> = {
  meta_muse: 'from-white to-[#b5d3ff]',
  anthropic_claude_duet: 'from-[#fff8f2] to-[#ffcfb4]',
  openai_chatgpt_dots: 'from-[#f2fdf8] to-[#b0ecd5]',
};

/** One agent at a time, large. */
export function FocusView({ views }: { views: ProviderView[] }) {
  const [chosen, setChosen] = useState<AgentProvider | undefined>(views[0]?.id);
  const view = views.find(({ id }) => id === chosen);
  return (
    <div className="grid gap-8 text-white lg:grid-cols-[20rem_1fr] lg:items-center lg:gap-12 xl:gap-20">
      <div>
        <h1 className="text-5xl font-bold tracking-tight md:text-6xl">Agents</h1>
        <p className="mt-3 text-[#c3c8ea]">
          {views.filter(({ connected }) => connected).length} of {views.length} connected
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-3 lg:mt-10 lg:grid-cols-1">
          {views.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === chosen}
                onClick={() => {
                  setChosen(item.id);
                }}
                className={cn(
                  'flex w-full items-center gap-4 rounded-2xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:p-4.5',
                  item.id === chosen
                    ? 'border-[#8890d8] bg-linear-to-br from-[#454c86] to-[#2a2f63]'
                    : 'border-white/12 bg-white/4 hover:bg-white/8',
                )}
              >
                <LogoTile view={item} className="size-11 rounded-xl p-2 lg:size-12" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold lg:text-lg">{item.name}</span>
                  <span className="block text-sm text-[#c3c8ea]">{item.vendor}</span>
                </span>
                <span
                  className={cn(
                    'size-2.5 shrink-0 rounded-full border-2',
                    item.connected ? 'border-hub-orbit bg-hub-orbit' : 'border-line-open-bright',
                  )}
                >
                  <span className="sr-only">{item.status.label}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {view ? (
        <article
          key={view.id}
          aria-labelledby="focused-agent"
          className="overflow-hidden rounded-[2rem] bg-card text-foreground shadow-lifted motion-safe:animate-open"
        >
          <div className={cn('relative isolate bg-linear-to-r p-6 sm:p-10', TINT[view.id])}>
            <CoilArt
              provider={view.id}
              className="absolute top-1/2 right-0 -z-10 h-[115%] -translate-y-1/2 max-sm:-right-24 max-sm:opacity-40"
            />
            <div className="flex items-center gap-4">
              <LogoTile view={view} className="size-17" />
              <StatusPill status={view.status} className="bg-white" />
            </div>
            <h2
              id="focused-agent"
              className="mt-6 text-4xl font-bold tracking-tight sm:max-w-[60%] sm:text-5xl"
            >
              {view.name}
            </h2>
            <p className="mt-1.5 text-lg text-muted-foreground">{view.vendor}</p>
          </div>
          <div className="space-y-6 p-6 sm:p-10">
            {view.agents.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Registered as</p>
                <ul className="-mx-3">
                  {view.agents.map((agent) => (
                    <li key={agent.id}>
                      <Link
                        href={agent.href}
                        className="flex min-h-12 items-center justify-between gap-4 rounded-lg px-3 py-2 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span className="min-w-0">
                          <span className="block font-bold wrap-anywhere">{agent.name}</span>
                          <span className="block text-sm text-muted-foreground">
                            <LastActivity agent={agent} />
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-5 shrink-0 text-muted-foreground"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <AgentChips view={view} />
            )}
            <TokenNote view={view} />
            <Facts view={view} className="border-t pt-6" />
            <DocsLink view={view} className="bg-[#1b2145] text-white hover:bg-[#2c3468]" />
          </div>
        </article>
      ) : null}
    </div>
  );
}
