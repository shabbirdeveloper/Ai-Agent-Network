'use client';

import { Columns3, LayoutGrid, Mic, Network, ScanSearch, Table2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { MouseEvent, ReactNode } from 'react';
import { Stage, type StageTone } from '@/components/layout/stage';
import type { ProviderView } from '@/lib/provider-views';
import { cn } from '@/lib/utils';
import { CardsView } from './cards-view';
import { CompareView } from './compare-view';
import { FocusView } from './focus-view';
import { MapView } from './map-view';
import { TableView } from './table-view';

const VIEWS = [
  { id: 'map', label: 'Map', icon: Network, tone: 'hub' },
  { id: 'cards', label: 'Cards', icon: Columns3, tone: 'light' },
  { id: 'table', label: 'Table', icon: Table2, tone: 'white' },
  { id: 'focus', label: 'Focus', icon: ScanSearch, tone: 'navy' },
  { id: 'compare', label: 'Compare', icon: LayoutGrid, tone: 'light' },
] as const satisfies readonly {
  id: string;
  label: string;
  icon: typeof Network;
  tone: StageTone;
}[];

type View = (typeof VIEWS)[number];

const SWITCHER = VIEWS.slice(0, 4);
const COMPARE = VIEWS[4];

/** The view is in the address, so it survives a reload and can be shared. */
const addressOf = ({ id }: View) => (id === 'map' ? '/agents' : `/agents?view=${id}`);

/** Every view uses data the page already has, so the switch does not ask the server again. */
function show(event: MouseEvent, view: View) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, '', addressOf(view));
}

const CHOSEN: Readonly<Record<StageTone, string>> = {
  hub: 'bg-[#12594a] text-white',
  light: 'bg-white text-foreground shadow-raised',
  white: 'bg-hub text-white',
  navy: 'bg-white text-[#1b2145]',
};

interface AgentViewsProps {
  appName: string;
  appLogo: string | null;
  views: ProviderView[];
  signedIn: boolean;
  /** Shown above every view, for example when the state could not be loaded. */
  notice?: ReactNode;
}

/** The Agents page in the way the person chose: a map, cards, a table, one agent, or side by side. */
export function AgentViews({ appName, appLogo, views, signedIn, notice }: AgentViewsProps) {
  const asked = useSearchParams().get('view');
  const view = VIEWS.find(({ id }) => id === asked) ?? VIEWS[0];
  const dark = view.tone === 'hub' || view.tone === 'navy';
  const outline = dark ? 'focus-visible:outline-gold' : 'focus-visible:outline-ring';
  return (
    <Stage wide tone={view.tone}>
      <div className="relative z-10 mb-8 flex flex-wrap items-center justify-between gap-3 lg:mb-10">
        <nav
          aria-label="View"
          className={cn(
            'grid grid-cols-4 gap-1 rounded-2xl p-1 max-sm:w-full',
            dark ? 'bg-white/8' : 'bg-secondary/70',
          )}
        >
          {SWITCHER.map((item) => (
            <a
              key={item.id}
              href={addressOf(item)}
              aria-current={item === view ? 'page' : undefined}
              onClick={(event) => {
                show(event, item);
              }}
              className={cn(
                'inline-flex min-h-11 items-center justify-center gap-2.5 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-5',
                outline,
                item === view && CHOSEN[view.tone],
                item !== view &&
                  (dark
                    ? 'text-white/80 hover:text-white'
                    : 'text-muted-foreground hover:text-foreground'),
              )}
            >
              <item.icon aria-hidden="true" className="size-4.5 shrink-0 max-sm:hidden" />
              {item.label}
            </a>
          ))}
        </nav>
        <div className="flex gap-3 max-sm:w-full max-sm:*:flex-1">
          <a
            href={addressOf(COMPARE)}
            aria-current={view === COMPARE ? 'page' : undefined}
            onClick={(event) => {
              show(event, COMPARE);
            }}
            className={cn(
              'inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl border px-5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
              outline,
              dark ? 'border-white/20 text-white hover:bg-white/8' : 'bg-card text-foreground',
              !dark && (view === COMPARE ? 'border-foreground' : 'hover:bg-accent'),
            )}
          >
            <COMPARE.icon aria-hidden="true" className="size-4.5 shrink-0" />
            {COMPARE.label}
          </a>
          {signedIn ? (
            <Link
              href="/meetings"
              className={cn(
                'inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl bg-gold px-5 text-sm font-semibold text-hub-to transition-colors hover:bg-[#f0d49f] focus-visible:outline-2 focus-visible:outline-offset-2',
                outline,
              )}
            >
              <Mic aria-hidden="true" className="size-4.5 shrink-0" />
              Start a meeting
            </Link>
          ) : null}
        </div>
      </div>
      {notice}
      {view.id === 'map' ? <MapView appName={appName} appLogo={appLogo} views={views} /> : null}
      {view.id === 'cards' ? <CardsView views={views} /> : null}
      {view.id === 'table' ? <TableView views={views} /> : null}
      {view.id === 'focus' ? <FocusView views={views} /> : null}
      {view.id === 'compare' ? <CompareView views={views} /> : null}
    </Stage>
  );
}
