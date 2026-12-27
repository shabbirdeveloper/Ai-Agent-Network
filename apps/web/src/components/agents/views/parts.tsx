import { BookOpen, CircleCheck, Clock3, Plus } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LocalTime } from '@/components/connections/local-time';
import type { AgentView, ProviderView } from '@/lib/provider-views';
import { cn } from '@/lib/utils';
import { ProviderLogo } from '../provider-logo';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function LogoTile({ view, className }: { view: ProviderView; className?: string }) {
  return (
    <span
      className={cn(
        'grid size-14 shrink-0 place-items-center rounded-2xl bg-white p-2.5 shadow-raised',
        className,
      )}
    >
      <ProviderLogo provider={view.id} className="size-full" />
    </span>
  );
}

const STATUS_STYLE = {
  live: 'bg-line-live-soft text-line-live-text',
  neutral: 'bg-muted text-muted-foreground',
  open: 'bg-line-open-soft text-line-open-text',
} as const;

/** A filled dot for a verified connection, a hollow one otherwise. */
export function StatusPill({
  status,
  className,
}: {
  status: ProviderView['status'];
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold',
        STATUS_STYLE[status.variant],
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-2 rounded-full border-2 border-current',
          status.variant === 'live' && 'bg-current',
        )}
      />
      {status.label}
    </span>
  );
}

export function ConnectedCount({
  views,
  className,
}: {
  views: ProviderView[];
  className?: string;
}) {
  const connected = views.filter((view) => view.connected).length;
  return (
    <p className={cn('flex items-center gap-2.5 font-semibold', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'size-2.5 rounded-full ring-4',
          connected > 0 ? 'bg-line-live ring-line-live/20' : 'bg-line-open ring-line-open/20',
        )}
      />
      {connected} of {views.length} connected
    </p>
  );
}

/** Names of the registered agents. Each opens its own page and says so when it is not connected. */
export function AgentChips({ view, className }: { view: ProviderView; className?: string }) {
  if (view.agents.length === 0) {
    return (
      <Link
        href={view.path}
        className={cn(
          'inline-flex min-h-8 items-center gap-2 rounded-md font-semibold underline underline-offset-4',
          FOCUS,
        )}
      >
        <Plus aria-hidden="true" className="size-4 shrink-0" />
        Set up {view.name}
      </Link>
    );
  }
  return (
    <div className={cn('flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm', className)}>
      <span className="text-muted-foreground">Registered as</span>
      <ul className="flex min-w-0 flex-wrap gap-1.5">
        {view.agents.map((agent) => (
          <li key={agent.id} className="min-w-0">
            <Link
              href={agent.href}
              className={cn(
                'inline-flex min-h-7 items-center gap-1.5 rounded-md bg-muted px-2.5 py-0.5 font-semibold wrap-anywhere transition-colors hover:bg-accent',
                FOCUS,
              )}
            >
              {agent.name}
              {agent.connected ? null : (
                <span className="font-normal text-muted-foreground">({agent.state})</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LastActivity({ agent }: { agent: AgentView }) {
  if (!agent.connected) return agent.state;
  if (agent.lastActivityAt === undefined) return 'Connected';
  if (agent.lastActivityAt === null) return 'No activity yet';
  return (
    <>
      Last activity <LocalTime at={agent.lastActivityAt} />
    </>
  );
}

function Fact({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </dt>
      <dd className="mt-1 text-muted-foreground">{children}</dd>
    </div>
  );
}

export function Facts({ view, className }: { view: ProviderView; className?: string }) {
  return (
    <dl className={cn('grid gap-5', className)}>
      <Fact
        title="Documented support"
        icon={<CircleCheck aria-hidden="true" className="size-4.5 shrink-0 text-line-live" />}
      >
        {view.documentedSupport}
      </Fact>
      <Fact
        title="Still to confirm"
        icon={<Clock3 aria-hidden="true" className="size-4.5 shrink-0 text-line-open" />}
      >
        {view.openQuestion}
      </Fact>
    </dl>
  );
}

export function TokenNote({ view }: { view: ProviderView }) {
  return view.tokenNote ? <p className="text-sm">{view.tokenNote}</p> : null;
}

interface DocsLinkProps {
  view: ProviderView;
  className?: string;
  /** A shorter label to show. The full one is still read out. */
  children?: ReactNode;
}

export function DocsLink({ view, className, children }: DocsLinkProps) {
  const label = `${view.vendor} documentation`;
  return (
    <a
      href={view.documentationUrl}
      target="_blank"
      rel="noreferrer"
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2.5 rounded-xl px-4 text-sm font-semibold transition-colors',
        FOCUS,
        className,
      )}
    >
      <BookOpen aria-hidden="true" className="size-4.5 shrink-0" />
      {children ?? label}
      <span className="sr-only">{children ? `: ${label}` : ''} (opens in a new tab)</span>
    </a>
  );
}
