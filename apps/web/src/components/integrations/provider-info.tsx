import { PROVIDER_CATALOG, openQuestionFor, type AgentProvider } from '@platform/contracts';
import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface ProviderInfoProps {
  provider: AgentProvider;
  name: string;
  /** When the provider calls us. */
  callsNote: string;
  connected: boolean;
  children?: ReactNode;
}

export function ProviderInfo({
  provider,
  name,
  callsNote,
  connected,
  children,
}: ProviderInfoProps) {
  const definition = PROVIDER_CATALOG[provider];
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>What is known about {name}</CardTitle>
          <CardDescription>
            {definition.vendor}. {callsNote}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <dl className="grid gap-4 sm:grid-cols-2 sm:gap-6">
          <div>
            <dt className="font-medium">Documented by {definition.vendor}</dt>
            <dd className="mt-1 text-muted-foreground">{definition.documentedSupport}</dd>
          </div>
          <div className="sm:border-l sm:pl-6">
            <dt className="font-medium">Still to confirm</dt>
            <dd className="mt-1 text-muted-foreground">{openQuestionFor(definition, connected)}</dd>
          </div>
        </dl>
        {children}
        <a
          href={definition.documentationUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-sm py-1 font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Read {definition.vendor}’s help page
          <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </CardContent>
    </Card>
  );
}
