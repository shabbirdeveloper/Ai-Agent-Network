import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ProviderView } from '@/lib/provider-views';
import { DocsLink, LastActivity, LogoTile, StatusPill } from './parts';

const ROWS: readonly { label: string; cell: (view: ProviderView) => ReactNode }[] = [
  { label: 'Status', cell: (view) => <StatusPill status={view.status} /> },
  {
    label: 'Registered as',
    cell: (view) =>
      view.agents.length > 0 ? (
        <ul className="space-y-2.5">
          {view.agents.map((agent) => (
            <li key={agent.id}>
              <Link
                href={agent.href}
                className="rounded-sm font-semibold wrap-anywhere underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {agent.name}
              </Link>
              <span className="block text-sm text-muted-foreground">
                <LastActivity agent={agent} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        'No agent yet'
      ),
  },
  { label: 'Documented support', cell: (view) => view.documentedSupport },
  { label: 'Still to confirm', cell: (view) => view.openQuestion },
  {
    label: 'Documentation',
    cell: (view) => (
      <DocsLink view={view} className="border hover:bg-muted">
        Docs
      </DocsLink>
    ),
  },
];

/** The same facts about every agent, side by side. */
export function CompareView({ views }: { views: ProviderView[] }) {
  return (
    <div className="space-y-8 text-foreground">
      <h1 className="text-4xl font-bold tracking-tight md:text-5xl">Compare agents</h1>
      <div
        role="region"
        aria-label="Comparison"
        // Keyboard users scroll it sideways where it does not fit.
        tabIndex={0}
        className="overflow-x-auto rounded-3xl border bg-card shadow-raised focus-visible:outline-2 focus-visible:outline-ring"
      >
        <table className="w-full min-w-2xl table-fixed text-left lg:min-w-4xl">
          <thead>
            <tr className="border-b">
              <td className="sticky left-0 w-28 bg-card md:w-44" />
              {views.map((view) => (
                <th key={view.id} scope="col" className="p-4 align-top font-normal md:p-5">
                  <LogoTile view={view} className="border" />
                  <span className="mt-3 block text-xl font-bold">{view.name}</span>
                  <span className="block text-sm text-muted-foreground">{view.vendor}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {ROWS.map(({ label, cell }) => (
              <tr key={label}>
                <th
                  scope="row"
                  className="sticky left-0 bg-card p-4 align-top text-sm font-semibold md:p-5"
                >
                  {label}
                </th>
                {views.map((view) => (
                  <td key={view.id} className="p-4 align-top md:p-5">
                    {cell(view)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
