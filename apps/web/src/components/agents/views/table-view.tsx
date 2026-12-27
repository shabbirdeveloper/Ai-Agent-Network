'use client';

import { ArrowDownAZ, ArrowUpZA, ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ProviderView } from '@/lib/provider-views';
import { cn } from '@/lib/utils';
import { ProviderLogo } from '../provider-logo';
import { ConnectedCount, DocsLink, LastActivity, StatusPill } from './parts';

const matches = (view: ProviderView, query: string) =>
  [view.name, view.vendor, ...view.agents.map((agent) => agent.name)].some((text) =>
    text.toLowerCase().includes(query),
  );

const CELL = 'align-middle max-xl:block max-xl:py-2 xl:px-3 xl:py-6';

/** On small screens each cell stands under the last one and says what it holds. */
function CellLabel({ children }: { children: string }) {
  return (
    <span aria-hidden="true" className="mb-1 block text-sm font-semibold xl:hidden">
      {children}
    </span>
  );
}

export function TableView({ views }: { views: ProviderView[] }) {
  const [query, setQuery] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [descending, setDescending] = useState<boolean | null>(null);
  const shown = views.filter((view) => matches(view, query.trim().toLowerCase()));
  if (descending !== null) {
    shown.sort((a, b) => a.name.localeCompare(b.name, 'en') * (descending ? -1 : 1));
  }
  const SortIcon = descending ? ArrowUpZA : ArrowDownAZ;
  return (
    <div className="space-y-6 text-foreground">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-serif text-5xl tracking-tight md:text-7xl">
          Agent <em className="text-line-live-text">directory</em>
        </h1>
        <ConnectedCount views={views} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="relative w-full sm:max-w-xs">
          <span className="sr-only">Search agents</span>
          <Search
            aria-hidden="true"
            className="absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Search agents"
            className="h-11 w-full rounded-lg border border-input bg-card pr-3 pl-11 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
        </label>
        <div
          role="group"
          aria-label="Details to show"
          className="flex rounded-lg border bg-card p-1"
        >
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={onlyOpen === value}
              onClick={() => {
                setOnlyOpen(value);
              }}
              className={cn(
                'min-h-9 rounded-md px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring',
                onlyOpen === value
                  ? 'bg-line-live-soft text-line-live-text'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {value ? 'Still to confirm' : 'All details'}
            </button>
          ))}
        </div>
      </div>
      {/* The roles keep this a table where small screens stack its cells. */}
      <table role="table" className="w-full border-t border-foreground text-left max-xl:block">
        <thead role="rowgroup" className="max-xl:sr-only">
          <tr role="row" className="border-b">
            <th
              role="columnheader"
              scope="col"
              aria-sort={descending === null ? undefined : descending ? 'descending' : 'ascending'}
              className="w-[24%] py-3"
            >
              <button
                type="button"
                onClick={() => {
                  setDescending(descending === false);
                }}
                className="inline-flex min-h-9 items-center gap-2 rounded-sm px-1 font-semibold focus-visible:outline-2 focus-visible:outline-ring"
              >
                Agent
                <SortIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              </button>
            </th>
            <th role="columnheader" scope="col" className="w-[24%] px-3 font-semibold">
              Registered as
            </th>
            {onlyOpen ? null : (
              <th role="columnheader" scope="col" className="px-3 font-semibold">
                Documented support
              </th>
            )}
            <th role="columnheader" scope="col" className="px-3 font-semibold">
              Still to confirm
            </th>
            <th role="columnheader" scope="col" className="w-20 px-3 font-semibold">
              Docs
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-xl:block">
          {shown.map((view) => (
            <tr
              key={view.id}
              role="row"
              className="border-b transition-colors hover:bg-line-live-soft/30 max-xl:block max-xl:py-5"
            >
              <th role="rowheader" scope="row" className={cn(CELL, 'font-normal xl:pl-1')}>
                <span className="flex items-center gap-4">
                  <ProviderLogo provider={view.id} className="size-10 shrink-0" />
                  <span className="min-w-0">
                    <Link
                      href={view.path}
                      className="rounded-sm text-lg font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {view.name}
                    </Link>
                    <span className="block text-sm text-muted-foreground">{view.vendor}</span>
                    <StatusPill status={view.status} className="mt-1.5 px-2.5 py-0.5" />
                  </span>
                </span>
              </th>
              <td role="cell" className={CELL}>
                <CellLabel>Registered as</CellLabel>
                {view.agents.length > 0 ? (
                  <ul className="space-y-2">
                    {view.agents.map((agent) => (
                      <li key={agent.id}>
                        <Link
                          href={agent.href}
                          className="inline-block rounded-md bg-muted px-2.5 py-0.5 text-sm font-semibold wrap-anywhere hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          {agent.name}
                        </Link>
                        <span className="mt-0.5 block text-sm text-muted-foreground">
                          <LastActivity agent={agent} />
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-muted-foreground">No agent yet</span>
                )}
              </td>
              {onlyOpen ? null : (
                <td role="cell" className={CELL}>
                  <CellLabel>Documented support</CellLabel>
                  {view.documentedSupport}
                </td>
              )}
              <td role="cell" className={CELL}>
                <CellLabel>Still to confirm</CellLabel>
                {view.openQuestion}
              </td>
              <td role="cell" className={CELL}>
                <DocsLink view={view} className="size-11 rounded-full border p-0 hover:bg-muted">
                  <span className="sr-only">Docs</span>
                </DocsLink>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
        <p role="status" className="text-muted-foreground">
          Showing {shown.length} of {views.length} agents
        </p>
        <a
          href="https://modelcontextprotocol.io/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center gap-2 rounded-sm font-semibold text-line-live-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        >
          What is MCP?
          <ExternalLink aria-hidden="true" className="size-4" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </div>
  );
}
