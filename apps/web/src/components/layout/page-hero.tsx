import type { AgentProvider } from '@platform/contracts';
import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { webEnvironment } from '@/lib/env';
import { cn } from '@/lib/utils';
import { BrandLogo } from './brand-logo';
import { Stage } from './stage';

const TILE = 'size-16 rounded-2xl sm:size-20 sm:rounded-3xl';

/** Whole only when a connection is verified. The page says the same in words below. */
function ConnectionLink({ connected }: { connected: boolean | null }) {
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
  /** The list that this page belongs to. */
  back?: { href: string; label: string };
  /** Shows this provider's mark, joined to our logo by a line. */
  provider?: AgentProvider;
  /** Whether a connection is verified. Null when that is not known, so no line is drawn. */
  connected?: boolean | null;
}

/** The dark top of a page. A page about one provider shows our logo joined to its mark. */
export function PageHero({ title, children, back, provider, connected = null }: PageHeroProps) {
  const { appName, appLogo } = webEnvironment();
  return (
    <Stage>
      {back ? (
        <p className="mb-6 text-sm">
          <NextLink
            href={back.href}
            className="inline-flex min-h-9 items-center rounded-sm font-medium text-hub-muted underline underline-offset-4 hover:text-hub-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            {back.label}
          </NextLink>
        </p>
      ) : null}
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-8">
        {provider ? (
          <div aria-hidden="true" className="flex shrink-0 items-center">
            <BrandLogo
              appName={appName}
              appLogo={appLogo}
              className={cn(TILE, 'border border-hub-orbit/30 p-2.5 text-3xl')}
            />
            <ConnectionLink connected={connected} />
            <span className={cn(TILE, 'grid place-items-center bg-card shadow-lifted')}>
              <ProviderLogo provider={provider} className="size-9 sm:size-11" />
            </span>
          </div>
        ) : null}
        <div className="min-w-0 space-y-3">
          <h1 className="text-4xl leading-none font-bold tracking-tight wrap-anywhere md:text-5xl">
            {title}
          </h1>
          <div className="max-w-prose wrap-anywhere text-hub-muted">{children}</div>
        </div>
      </div>
    </Stage>
  );
}
