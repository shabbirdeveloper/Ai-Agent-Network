'use client';

import { BookOpen, Pause, Play } from 'lucide-react';
import { useState } from 'react';
import type { ProviderView } from '@/lib/provider-views';
import { cn } from '@/lib/utils';
import { AgentDialog } from './agent-dialog';
import { AgentChips, DocsLink, Facts, LogoTile, StatusPill, TokenNote } from './parts';

interface Orbit {
  radius: number;
  /** Part of the ring that is drawn brighter, as dash lengths. */
  arc?: string;
  dashed?: boolean;
  dots: { angle: number; size: number; gold?: boolean }[];
  motion: string;
}

const ORBITS: readonly Orbit[] = [
  {
    radius: 182,
    arc: '90 1054',
    dots: [
      { angle: 232, size: 3, gold: true },
      { angle: 70, size: 3 },
    ],
    motion: 'motion-safe:animate-[spin_48s_linear_infinite]',
  },
  {
    radius: 236,
    arc: '130 1353',
    dots: [
      { angle: 205, size: 5 },
      { angle: 298, size: 3 },
      { angle: 118, size: 5 },
    ],
    motion: 'motion-safe:animate-[spin_80s_linear_infinite_reverse]',
  },
  {
    radius: 292,
    dashed: true,
    dots: [
      { angle: 272, size: 5 },
      { angle: 115, size: 3 },
    ],
    motion: 'motion-safe:animate-[spin_120s_linear_infinite]',
  },
  {
    radius: 328,
    arc: '150 1911',
    dots: [
      { angle: 147, size: 5, gold: true },
      { angle: 238, size: 3 },
      { angle: 313, size: 3 },
      { angle: 81, size: 3, gold: true },
    ],
    motion: 'motion-safe:animate-[spin_160s_linear_infinite_reverse]',
  },
];

const point = (radius: number, angle: number) => {
  const turn = (angle * Math.PI) / 180;
  return {
    cx: Math.round(350 + radius * Math.cos(turn)),
    cy: Math.round(350 + radius * Math.sin(turn)),
  };
};

/** Each ring is its own layer, so turning it costs the browser almost nothing. */
function Orbits() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 left-1/2 size-[31rem] -translate-1/2 sm:size-[38rem] xl:size-[46rem]"
    >
      <div className="absolute inset-[20%] rounded-full bg-[#1fae7f]/45 blur-3xl motion-safe:animate-breathe" />
      <svg viewBox="0 0 700 700" className="absolute inset-0 size-full text-hub-orbit">
        <circle
          cx="350"
          cy="350"
          r="213"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.45"
          strokeWidth="6"
          strokeDasharray="1 6.43"
        />
      </svg>
      {ORBITS.map(({ radius, arc, dashed, dots, motion }) => (
        <svg
          key={radius}
          viewBox="0 0 700 700"
          className={cn('absolute inset-0 size-full text-hub-orbit', motion)}
        >
          <g fill="none" stroke="currentColor">
            <circle
              cx="350"
              cy="350"
              r={radius}
              strokeOpacity={dashed ? 0.4 : 0.22}
              strokeDasharray={dashed ? '1.5 7' : undefined}
            />
            {arc ? (
              <circle cx="350" cy="350" r={radius} strokeWidth="1.5" strokeDasharray={arc} />
            ) : null}
          </g>
          {dots.map(({ angle, size, gold }) => (
            <g key={angle} className={gold ? 'fill-gold' : 'fill-hub-orbit'}>
              <circle {...point(radius, angle)} r={size * 2.2} fillOpacity="0.18" />
              <circle {...point(radius, angle)} r={size} />
            </g>
          ))}
        </svg>
      ))}
    </div>
  );
}

interface HubProps {
  appName: string;
  appLogo: string | null;
  connected: number;
  total: number;
}

function Hub({ appName, appLogo, connected, total }: HubProps) {
  return (
    <div className="relative grid size-60 place-items-center rounded-full border-[6px] border-hub-orbit/25 bg-hub-to bg-linear-to-b from-[#0f5a4a] to-[#03231f] shadow-[0_0_4rem_#1fae7f59] ring-1 ring-hub-orbit/50 sm:size-72 xl:size-80">
      <div className="flex max-w-[85%] flex-col items-center text-center">
        {appLogo ? (
          // next/image adds an inline style, which the content security policy blocks.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={appLogo}
            alt=""
            width={570}
            height={500}
            fetchPriority="high"
            className="h-auto w-24 object-contain drop-shadow-2xl sm:w-28 xl:w-34"
          />
        ) : (
          <span aria-hidden="true" className="text-6xl font-bold">
            {Array.from(appName)[0]?.toUpperCase()}
          </span>
        )}
        <p className="mt-3 text-lg leading-tight font-bold wrap-anywhere xl:text-2xl">{appName}</p>
        <p className="mt-1.5 flex items-center gap-2 text-sm text-hub-orbit xl:text-base">
          <span
            aria-hidden="true"
            className={cn('size-2 rounded-full', connected > 0 ? 'bg-hub-orbit' : 'bg-gold')}
          />
          {connected} of {total} connected
        </p>
      </div>
    </div>
  );
}

/** Where a line leaves the hub and how far its light travels down, for the three rows. */
const FLOW = ['[--flow:-23.3%]', '[--flow:0%]', '[--flow:23.3%]'] as const;

/**
 * The lines from the hub to each agent, on wide screens. A line stays visibly broken, and carries
 * no light, until that connection is verified. Every card says the same in words.
 */
function Lines({ views }: { views: ProviderView[] }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 right-0 left-[calc(50%+4rem)] motion-safe:animate-draw"
    >
      <svg viewBox="0 0 100 600" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {views.map((view, index) => {
          const end = ((index + 0.5) / views.length) * 600;
          const start = 300 + (end - 300) * 0.3;
          return (
            <path
              key={view.id}
              d={`M0 ${start}C55 ${start} 45 ${end} 100 ${end}`}
              fill="none"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              strokeDasharray={view.connected ? undefined : '7 9'}
              className={view.connected ? 'stroke-hub-orbit' : 'stroke-line-open-bright'}
            />
          );
        })}
      </svg>
      {views.map((view, index) =>
        view.connected ? (
          <span
            key={view.id}
            className={cn(
              'absolute inset-0 motion-safe:animate-flow motion-reduce:hidden',
              FLOW[index],
              index === 1 && '[animation-delay:1.1s]',
              index === 2 && '[animation-delay:2s]',
            )}
          >
            <span className="absolute -top-1.25 -left-1.25 size-2.5 rounded-full bg-hub-foreground shadow-[0_0_12px_3px_#6ee7b7]" />
          </span>
        ) : null,
      )}
    </div>
  );
}

function MapCard({ view, onOpen }: { view: ProviderView; onOpen: () => void }) {
  const titleId = `agent-${view.id}`;
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      data-dark
      className="@container relative min-w-0 flex-1 rounded-3xl border border-hub-orbit/25 bg-[#0c2c27] bg-linear-to-br from-[#12372f] to-[#0a2622] text-foreground transition-colors focus-within:border-hub-orbit/60 hover:border-hub-orbit/60"
    >
      {/* Where the line arrives. */}
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-1/2 -left-2 hidden size-4 -translate-y-1/2 rounded-full border-3 bg-hub-to xl:block',
          view.connected
            ? 'border-hub-orbit/40 after:absolute after:inset-px after:rounded-full after:bg-hub-orbit'
            : 'border-line-open-bright',
        )}
      />
      <div className="flex h-full flex-col justify-center gap-4 p-5 sm:px-7">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <LogoTile view={view} />
          <div className="min-w-0 flex-1 basis-32">
            <h2 id={titleId} className="text-xl leading-tight font-bold sm:text-2xl">
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onOpen}
                className="rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                {view.name}
              </button>
            </h2>
            <p className="text-sm text-muted-foreground">{view.vendor}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusPill
              status={view.status}
              className={cn(
                'border border-current/25',
                view.status.variant === 'live' && 'bg-[#0d4a3a] text-hub-orbit',
                view.status.variant === 'open' && 'bg-[#3a2c10] text-[#f3c877]',
              )}
            />
            <DocsLink view={view} className="min-h-9 border px-3 hover:bg-accent max-sm:hidden">
              Docs
            </DocsLink>
          </div>
        </div>
        <AgentChips view={view} />
        <TokenNote view={view} />
        <Facts
          view={view}
          className="border-t pt-4 text-sm max-sm:hidden @xl:grid-cols-2 @xl:gap-8 @3xl:text-base"
        />
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onOpen}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:hidden"
        >
          <BookOpen aria-hidden="true" className="size-4.5" />
          Details<span className="sr-only"> of {view.name}</span>
        </button>
      </div>
    </div>
  );
}

interface MapViewProps {
  appName: string;
  appLogo: string | null;
  views: ProviderView[];
}

/** The hub in the middle of its orbits, joined to every agent. */
export function MapView({ appName, appLogo, views }: MapViewProps) {
  const [opened, setOpened] = useState<ProviderView | null>(null);
  const [paused, setPaused] = useState(false);
  const Icon = paused ? Play : Pause;
  return (
    <div data-paused={paused}>
      <h1 className="sr-only">Agents</h1>
      <div className="flex flex-col xl:flex-row">
        <div className="relative grid shrink-0 place-items-center py-12 xl:w-[43%] xl:py-0 xl:pr-[7%]">
          <Orbits />
          <div className="absolute inset-0 max-xl:hidden">
            <Lines views={views} />
          </div>
          <Hub
            appName={appName}
            appLogo={appLogo}
            connected={views.filter((view) => view.connected).length}
            total={views.length}
          />
        </div>
        <ul className="relative grid min-w-0 flex-1 xl:auto-rows-fr">
          {views.map((view) => (
            <li key={view.id} className="relative flex min-w-0 pt-7 xl:py-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-0 left-1/2 h-7 overflow-hidden border-l-2 xl:hidden',
                  view.connected ? 'border-hub-orbit' : 'border-dashed border-line-open-bright',
                )}
              />
              <MapCard
                view={view}
                onOpen={() => {
                  setOpened(view);
                }}
              />
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        onClick={() => {
          setPaused(!paused);
        }}
        className="relative mt-6 inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-hub-muted hover:text-hub-foreground focus-visible:outline-2 focus-visible:outline-gold motion-reduce:hidden"
      >
        <Icon aria-hidden="true" className="size-4" />
        {paused ? 'Play motion' : 'Pause motion'}
      </button>
      {opened ? (
        <AgentDialog
          view={opened}
          onClose={() => {
            setOpened(null);
          }}
        />
      ) : null}
    </div>
  );
}
