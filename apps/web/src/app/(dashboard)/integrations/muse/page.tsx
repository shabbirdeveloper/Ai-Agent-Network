import { isSimulatedClient, type AgentLink, type Organization } from '@platform/contracts';
import { MUSE_PROVIDER, isRealConnection, museState } from '@platform/muse';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CreateOrganizationForm } from '@/components/agents/registration-forms';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { STATE_LABELS } from '@/components/connections/labels';
import { RegisterMuseForm } from '@/components/muse/forms';
import { ProviderInfo } from '@/components/muse/provider-info';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { loadManagedOrganizations } from '@/lib/agent-management';
import { loadAgentLinks } from '@/lib/connections';
import { requireSession, type Session } from '@/lib/session';

export const metadata: Metadata = { title: 'Muse AI' };

async function load(
  session: Session,
): Promise<{ links: AgentLink[]; organizations: Organization[] } | null> {
  if (session.state !== 'signed_in') return null;
  try {
    const [links, organizations] = await Promise.all([
      loadAgentLinks(session.accessToken),
      loadManagedOrganizations(session.accessToken),
    ]);
    return { links: links.filter(({ provider }) => provider === MUSE_PROVIDER), organizations };
  } catch (error) {
    console.error('Could not load Muse agents', error);
    return null;
  }
}

function MuseAgents({ links }: { links: AgentLink[] }) {
  return (
    <section aria-labelledby="muse-agents" className="space-y-3">
      <h2 id="muse-agents" className="text-xl font-semibold">
        Your Muse agents
      </h2>
      <Card>
        <ul className="divide-y">
          {links.map((link) => {
            const { label, variant } = STATE_LABELS[museState(link)];
            const simulated = isSimulatedClient(link.clientName);
            return (
              <li
                key={link.agentId}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-5 text-sm"
              >
                <div className="min-w-0">
                  <Link
                    href={`/integrations/muse/${link.organizationId}/${link.agentId}`}
                    className="rounded-sm text-base font-medium wrap-anywhere text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {link.agentName}
                  </Link>
                  <p className="wrap-anywhere text-muted-foreground">{link.organizationName}</p>
                </div>
                <Badge variant={simulated ? 'neutral' : variant}>
                  {simulated ? `Simulated: ${label.toLowerCase()}` : label}
                </Badge>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

export default async function MusePage() {
  const session = await requireSession();
  const data = await load(session);
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Muse AI</h1>
        <p className="max-w-prose text-muted-foreground">
          Connect the Muse you already use to this platform, and choose exactly what it may do here.
        </p>
      </div>
      <ProviderInfo connected={data?.links.some(isRealConnection) ?? false} />
      {data ? (
        <>
          <AutoRefresh />
          {data.links.length > 0 ? <MuseAgents links={data.links} /> : null}
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>
                {data.organizations.length > 0
                  ? 'Connect a Muse agent'
                  : 'Create an organization first'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.organizations.length > 0 ? (
                <RegisterMuseForm
                  organizations={data.organizations.map(({ id, name }) => ({ id, name }))}
                />
              ) : (
                <CreateOrganizationForm />
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
      {session.state === 'signed_in' && !data ? (
        <Alert role="alert">
          <AlertTitle>Muse agents could not be loaded</AlertTitle>
          <p>The API is not answering. Check System status, then reload this page.</p>
        </Alert>
      ) : null}
    </>
  );
}
