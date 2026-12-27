import type { ServiceStatus } from '@/lib/platform-api';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SERVICE_LABELS } from '@/lib/service-labels';
import { ConnectionTest } from './connection-test';

interface EndpointCardProps {
  endpoint: string;
  loopback: boolean;
  readiness: ServiceStatus['readiness'];
}

export function EndpointCard({ endpoint, loopback, readiness }: EndpointCardProps) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>MCP server</CardTitle>
          <CardDescription>The one address that every agent connects to.</CardDescription>
        </div>
        <Badge variant={readiness?.status === 'ready' ? 'live' : 'open'}>
          {readiness ? SERVICE_LABELS[readiness.status] : 'Not reachable'}
        </Badge>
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
