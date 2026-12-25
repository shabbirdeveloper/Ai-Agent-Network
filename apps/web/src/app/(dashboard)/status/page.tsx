import type { DependencyStatus, Readiness } from '@platform/contracts';
import type { Metadata } from 'next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getServiceStatuses } from '@/lib/platform-api';
import { requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'System status' };

const SERVICE_LABEL: Record<Readiness['status'], string> = {
  ready: 'Working',
  degraded: 'Setup incomplete',
  not_ready: 'Not working',
};

const CHECK_LABEL: Record<DependencyStatus, string> = {
  ok: 'Working',
  unavailable: 'Not responding',
  not_configured: 'Not set up',
};

const CHECK_NAME: Record<string, string> = {
  authentication: 'Sign-in',
  database: 'Database',
};

export default async function StatusPage() {
  await requireSession();
  const services = await getServiceStatuses();
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">System status</h1>
        <p className="text-muted-foreground">Checked when you opened this page.</p>
      </div>
      <ul className="grid gap-4 lg:grid-cols-2">
        {services.map(({ name, description, readiness }) => (
          <li key={name}>
            <Card className="h-full">
              <CardHeader>
                <div>
                  <CardTitle>{name}</CardTitle>
                  <CardDescription>{description}</CardDescription>
                </div>
                <Badge variant={readiness?.status === 'ready' ? 'live' : 'open'}>
                  {readiness ? SERVICE_LABEL[readiness.status] : 'Not reachable'}
                </Badge>
              </CardHeader>
              {readiness ? (
                <CardContent>
                  <dl className="divide-y text-sm">
                    {Object.entries(readiness.checks).map(([check, state]) => (
                      <div key={check} className="flex justify-between gap-4 py-2">
                        <dt>{CHECK_NAME[check] ?? check}</dt>
                        <dd className="text-muted-foreground">{CHECK_LABEL[state]}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
