import { openQuestionFor } from '@platform/contracts';
import { Plug, Unplug } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ProviderCard } from '@/lib/platform-api';

export function AgentCard({ provider, connected, verifiedByToken, agentNames }: ProviderCard) {
  const titleId = `agent-${provider.id}`;
  return (
    <Card role="group" aria-labelledby={titleId} className="min-w-0 flex-1">
      <CardHeader>
        <div>
          <CardTitle id={titleId}>{provider.name}</CardTitle>
          <CardDescription>{provider.vendor}</CardDescription>
        </div>
        {connected ? (
          <Badge variant="live">
            <Plug aria-hidden="true" />
            Connected
          </Badge>
        ) : (
          <Badge variant={verifiedByToken ? 'neutral' : 'open'}>
            <Unplug aria-hidden="true" />
            {verifiedByToken ? 'Verified by token' : 'Disconnected'}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {agentNames.length > 0 ? <p>Registered: {agentNames.join(', ')}</p> : null}
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="font-medium">Documented support</dt>
            <dd className="mt-1 text-muted-foreground">{provider.documentedSupport}</dd>
          </div>
          <div>
            <dt className="font-medium">Still to confirm</dt>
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
          className="inline-block rounded-sm py-1 font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Read {provider.vendor}’s documentation
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </CardContent>
    </Card>
  );
}
