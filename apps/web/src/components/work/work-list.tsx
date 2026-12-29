import type { WorkItem, WorkPage } from '@platform/contracts';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { LocalTime } from '@/components/connections/local-time';
import { Card } from '@/components/ui/card';
import type { Extra } from '@/lib/meetings';

function WorkEntry({ item }: { item: WorkItem }) {
  const { kind, agentName, provider, title, details, link, createdAt } = item;
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-4 p-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          {provider ? (
            <span className="grid size-10 shrink-0 place-items-center rounded-full border bg-card">
              <ProviderLogo provider={provider} className="size-5" />
            </span>
          ) : null}
          <span className="min-w-0 flex-1 space-y-0.5">
            <span dir="auto" className="block font-semibold wrap-anywhere">
              {title}
            </span>
            <span className="block text-sm wrap-anywhere text-muted-foreground">
              {agentName ?? 'A removed agent'}, <LocalTime at={createdAt} />
              {kind === 'task' ? '. Result of a task.' : null}
            </span>
            <span dir="auto" className="line-clamp-2 pt-1 text-sm wrap-anywhere group-open:hidden">
              {details}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="mt-2.5 size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-4 px-5 pb-5">
          <p
            dir="auto"
            className="rounded-xl bg-muted px-4 py-3 leading-relaxed wrap-anywhere whitespace-pre-wrap"
          >
            {details}
          </p>
          {link ? (
            <p className="text-sm">
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex min-h-9 items-center gap-2 rounded-sm font-medium wrap-anywhere text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                Open on {new URL(link).host}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          ) : null}
        </div>
      </details>
    </li>
  );
}

interface WorkListProps {
  work: Extra<WorkPage>;
  /** Shown when there is nothing. */
  empty: string;
}

/** Everything here is an agent's own words, so it is shown as text and never as markup. */
export function WorkList({ work, empty }: WorkListProps) {
  return (
    <Card>
      {!work.ok ? (
        <p className="p-5 text-sm text-muted-foreground">
          The work could not be loaded. Reload the page to try again.
        </p>
      ) : work.value.work.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y">
          {work.value.work.map((item) => (
            <WorkEntry key={item.id} item={item} />
          ))}
        </ul>
      )}
    </Card>
  );
}
