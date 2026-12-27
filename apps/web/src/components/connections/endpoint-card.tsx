import { Suspense } from 'react';
import type { ServiceStatus } from '@/lib/platform-api';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SERVICE_LABELS } from '@/lib/service-labels';
import { ConnectionTest } from './connection-test';

interface EndpointCardProps {
  endpoint: string;
  loopback: boolean;
  readiness: Promise<ServiceStatus['readiness']>;
}

async function ReadinessBadge({ readiness }: Pick<EndpointCardProps, 'readiness'>) {
  const answer = await readiness;
  return (
    <Badge variant={answer?.status === 'ready' ? 'live' : 'open'}>
      {answer ? SERVICE_LABELS[answer.status] : 'Not reachable'}
    </Badge>
  );
}

export function EndpointCard({ endpoint, loopback, readiness }: EndpointCardProps) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>MCP server</CardTitle>
          <CardDescription>The one address that every agent connects to.</CardDescription>
        </div>
        <Suspense fallback={<Badge variant="neutral">Checking</Badge>}>
          <ReadinessBadge readiness={readiness} />
        </Suspense>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <code className="block rounded-md bg-muted px-3 py-2 text-base wrap-anywhere">
          {endpoint}
        </code>
        {loopback ? (
          <p className="text-muted-foreground">
            Local address: it works only on this computer. Agents that run in a vendor’s cloud
            cannot reach it.
          </p>
        ) : null}
        <ConnectionTest />
      </CardContent>
    </Card>
  );
}
