import type { AgentProvider } from '@platform/contracts';
import type { ReactNode } from 'react';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { webEnvironment } from '@/lib/env';
import { cn } from '@/lib/utils';
import { BrandLogo } from './brand-logo';
import { Orbits } from './orbits';

const TILE = 'size-14 rounded-2xl sm:size-16';

/** Whole only when a connection is verified. The page says the same in words below. */
function Link({ connected }: { connected: boolean | null }) {
  if (connected === null) return <span className="w-3" />;
  const line = cn('h-0.75 w-3 sm:w-5', connected ? 'bg-hub-orbit' : 'bg-line-open-bright');
  return (
    <span className="flex items-center">
      <span className={line} />
      {connected ? null : <span className="w-2" />}
      <span
        className={cn(
          'size-3 rounded-full border-2',
          connected ? 'border-hub-orbit bg-hub-orbit' : 'border-line-open-bright',
        )}
      />
      <span className={line} />
    </span>
  );
}

interface PageHeroProps {
  title: string;
  children: ReactNode;
  /** Shows this provider's mark, joined to our logo by a line. */
  provider?: AgentProvider;
  /** Whether a connection is verified. Null when that is not known, so no line is drawn. */
  connected?: boolean | null;
}

/** The dark band at the top of a page: our logo, and the provider that the page is about. */
export function PageHero({ title, children, provider, connected = null }: PageHeroProps) {
  const { appName, appLogo } = webEnvironment();
  return (
    <div className="relative isolate flex flex-col gap-5 overflow-hidden rounded-2xl bg-hub bg-linear-to-br from-hub-from to-hub-to p-5 text-hub-foreground shadow-raised sm:flex-row sm:items-center sm:gap-7 sm:p-7">
      <Orbits wide />
      <div aria-hidden="true" className="relative flex shrink-0 items-center">
        <BrandLogo
          appName={appName}
          appLogo={appLogo}
          className={cn(TILE, 'border border-hub-orbit/30 p-2 text-2xl')}
        />
        {provider ? (
          <>
            <Link connected={connected} />
            <span className={cn(TILE, 'grid place-items-center bg-card')}>
              <ProviderLogo provider={provider} className="size-8 sm:size-9" />
            </span>
          </>
        ) : null}
      </div>
      <div className="relative min-w-0 space-y-1.5">
        <h1 className="text-3xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-4xl">
          {title}
        </h1>
        <div className="max-w-prose wrap-anywhere text-hub-muted">{children}</div>
      </div>
    </div>
  );
}
