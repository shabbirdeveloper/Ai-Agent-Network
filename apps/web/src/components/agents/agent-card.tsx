import { openQuestionFor } from '@platform/contracts';
import { ExternalLink } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import type { ProviderCard } from '@/lib/platform-api';
import { ProviderLogo } from './provider-logo';

function ConnectionBadge({
  connected,
  verifiedByToken,
}: Pick<ProviderCard, 'connected' | 'verifiedByToken'>) {
  if (connected) return <StatusBadge variant="live">Connected</StatusBadge>;
  if (verifiedByToken) return <StatusBadge variant="neutral">Verified by token</StatusBadge>;
  return <StatusBadge variant="open">Disconnected</StatusBadge>;
}

export function AgentCard({ provider, connected, verifiedByToken, agentNames }: ProviderCard) {
  const titleId = `agent-${provider.id}`;
  return (
    <Card role="group" aria-labelledby={titleId} className="@container min-w-0 flex-1">
      <CardHeader className="p-6 pb-4">
        <div className="flex items-center gap-4">
          <ProviderLogo provider={provider.id} className="size-11 shrink-0" />
          <div>
            <CardTitle id={titleId} className="text-xl font-bold">
              {provider.name}
            </CardTitle>
            <CardDescription className="text-base">{provider.vendor}</CardDescription>
          </div>
        </div>
        <ConnectionBadge connected={connected} verifiedByToken={verifiedByToken} />
      </CardHeader>
      <CardContent className="space-y-4 px-6 pb-6 text-sm">
        {agentNames.length > 0 ? (
          <p className="wrap-anywhere">Registered: {agentNames.join(', ')}</p>
        ) : null}
        <dl className="grid gap-4 @md:grid-cols-2 @md:gap-6">
          <div>
            <dt className="font-semibold">Documented support</dt>
            <dd className="mt-1 text-muted-foreground">{provider.documentedSupport}</dd>
          </div>
          <div className="@md:border-l @md:pl-6">
            <dt className="font-semibold">Still to confirm</dt>
            <dd className="mt-1 text-muted-foreground">{openQuestionFor(provider, connected)}</dd>
          </div>
        </dl>
        {verifiedByToken && !connected ? (
          <p>
            A client with this agent’s access token completed a test call. A token does not prove
            that the client is {provider.name}.
          </p>
        ) : null}
        <a
          href={provider.documentationUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-sm py-1 font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Read {provider.vendor}’s documentation
          <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </CardContent>
    </Card>
  );
}
