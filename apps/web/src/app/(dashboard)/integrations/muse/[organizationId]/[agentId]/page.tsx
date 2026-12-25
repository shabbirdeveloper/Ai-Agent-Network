import type { AgentExchange, AgentLink, ConnectionStep } from '@platform/contracts';
import { MUSE_PROVIDER, type MuseAuthMethod, type MuseOAuthDetails } from '@platform/muse';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { ActivityHistory, SecurityEvents } from '@/components/connections/agent-history';
import { ConnectionLog } from '@/components/muse/connection-log';
import { Exchange } from '@/components/muse/exchange';
import { CredentialForm, DisconnectForm, RenameForm } from '@/components/muse/forms';
import { LiveUpdates } from '@/components/muse/live-updates';
import { StatusCard } from '@/components/muse/status-card';
import { TryIt } from '@/components/muse/try-it';
import { ConnectionWizard } from '@/components/muse/wizard';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { describeFailure } from '@/lib/api-client';
import { loadAgentAccess, loadAgentLinks, mcpEndpoint, type AgentAccess } from '@/lib/connections';
import { loadConnectionSteps, loadExchange, loadMuseOAuthDetails } from '@/lib/muse';
import { requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'Muse connection' };

const pageParams = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const pageQuery = z.object({
  before: z.uuid().optional().catch(undefined),
  method: z.enum(['oauth', 'token']).optional().catch(undefined),
});

interface MuseAgentPageProps {
  params: Promise<{ organizationId: string; agentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

interface Management {
  access: AgentAccess;
  steps: ConnectionStep[];
  oauth: MuseOAuthDetails;
}

export default async function MuseAgentPage({ params, searchParams }: MuseAgentPageProps) {
  const session = await requireSession();
  const parsed = pageParams.safeParse(await params);
  if (session.state !== 'signed_in' || !parsed.success) notFound();
  const { accessToken } = session;
  const agent = parsed.data;
  const { before = null, method: asked } = pageQuery.parse(await searchParams);

  let link: AgentLink | undefined;
  let exchange: AgentExchange;
  let management: Management | null = null;
  try {
    link = (await loadAgentLinks(accessToken)).find(
      (candidate) =>
        candidate.agentId === agent.agentId &&
        candidate.organizationId === agent.organizationId &&
        candidate.provider === MUSE_PROVIDER,
    );
    if (!link) notFound();
    exchange = await loadExchange(accessToken, agent);
    if (link.canManage) {
      const [access, steps, oauth] = await Promise.all([
        loadAgentAccess(accessToken, agent, before),
        loadConnectionSteps(accessToken, agent),
        loadMuseOAuthDetails(accessToken),
      ]);
      management = { access, steps, oauth };
    }
  } catch (error) {
    unstable_rethrow(error);
    return (
      <Alert role="alert">
        <AlertTitle>This agent could not be loaded</AlertTitle>
        <p>{describeFailure(error)}</p>
      </Alert>
    );
  }

  const now = new Date();
  const path = `/integrations/muse/${link.organizationId}/${link.agentId}`;
  const isLive = (item: { revokedAt: string | null; expiresAt: string }) =>
    !item.revokedAt && new Date(item.expiresAt) > now;
  const liveToken = management?.access.credentials.some(isLive) ?? false;
  const liveGrant = management?.access.grants.some(isLive) ?? false;
  const method: MuseAuthMethod = asked ?? (liveToken && !liveGrant ? 'token' : 'oauth');
  // The newest one decides, because replacing keeps its permissions.
  const canKeep = management?.access.credentials[0]?.revokedAt === null;

  return (
    <>
      <div className="space-y-2">
        <p className="text-sm">
          <Link href="/integrations/muse" className="font-medium text-primary underline">
            All Muse agents
          </Link>
        </p>
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">{link.agentName}</h1>
        <p className="wrap-anywhere text-muted-foreground">Muse AI, {link.organizationName}</p>
        <LiveUpdates {...agent} />
      </div>
      <StatusCard link={link} />
      {management ? (
        <ConnectionWizard
          agent={agent}
          link={link}
          method={method}
          path={path}
          endpoint={mcpEndpoint()}
          oauth={management.oauth}
          grants={management.access.grants}
          credentials={management.access.credentials}
          steps={management.steps}
          now={now}
        />
      ) : null}
      <Exchange agent={agent} agentName={link.agentName} exchange={exchange} scopes={link.scopes} />
      {management ? (
        <>
          <TryIt scopes={link.scopes} />
          <ConnectionLog steps={management.steps} />
          <ActivityHistory
            path={path}
            activity={management.access.activity}
            nextBefore={management.access.nextBefore}
            newest={before === null}
          />
          <SecurityEvents events={management.access.events} />
          <section aria-labelledby="manage" className="space-y-3">
            <h2 id="manage" className="text-xl font-semibold">
              Manage this agent
            </h2>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle>Name</CardTitle>
                </CardHeader>
                <CardContent>
                  <RenameForm agent={agent} name={link.agentName} />
                </CardContent>
              </Card>
              {canKeep ? (
                <Card className="min-w-0">
                  <CardHeader>
                    <div>
                      <CardTitle>Replace the access token</CardTitle>
                      <CardDescription>
                        Same permissions, new token. The old one stops working at once. To change
                        permissions, use step 3 above.
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <CredentialForm agent={agent} keepPermissions />
                  </CardContent>
                </Card>
              ) : null}
              <Card className="min-w-0">
                <CardHeader>
                  <div>
                    <CardTitle>Disconnect</CardTitle>
                    <CardDescription>
                      Ends every sign-in and token at once. The history stays. Remove the connector
                      in Muse too, under Settings, Connectors.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  {liveToken || liveGrant ? (
                    <DisconnectForm agent={agent} name={link.agentName} />
                  ) : (
                    <p className="text-sm">Nothing is connected.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </section>
        </>
      ) : (
        <p className="text-sm">
          Owners and admins of {link.organizationName} can manage this connection.
        </p>
      )}
    </>
  );
}
