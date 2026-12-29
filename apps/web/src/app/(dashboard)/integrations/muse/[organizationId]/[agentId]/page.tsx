import type { AgentExchange, AgentLink, ConnectionStep, WorkPage } from '@platform/contracts';
import {
  MUSE_PROVIDER,
  TEST_PROMPTS,
  type MuseAuthMethod,
  type MuseOAuthDetails,
} from '@platform/muse';
import type { Metadata } from 'next';
import { notFound, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { ActivityHistory, SecurityEvents } from '@/components/connections/agent-history';
import { RetryNotice } from '@/components/connections/retry-notice';
import { ConnectionLog } from '@/components/integrations/connection-log';
import { Exchange } from '@/components/integrations/exchange';
import { LiveUpdates } from '@/components/integrations/live-updates';
import { ManageAgent } from '@/components/integrations/manage-agent';
import { StatusCard } from '@/components/integrations/status-card';
import { TryIt } from '@/components/integrations/try-it';
import { isLiveAccess } from '@/components/integrations/wizard-steps';
import { CredentialForm } from '@/components/muse/forms';
import { museStatus } from '@/components/muse/status';
import { ConnectionWizard } from '@/components/muse/wizard';
import { PageHero } from '@/components/layout/page-hero';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { WorkSection } from '@/components/work/work-section';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { describeFailure } from '@/lib/api-client';
import {
  loadAgentAccess,
  loadAgentLinks,
  mcpEndpoint,
  type AgentAccess,
  type AgentReference,
} from '@/lib/connections';
import { loadConnectionSteps, loadExchange } from '@/lib/integrations';
import { loadMuseOAuthDetails } from '@/lib/muse';
import type { Extra } from '@/lib/meetings';
import { requireSession } from '@/lib/session';
import { loadWork } from '@/lib/work';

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

async function loadManagement(
  accessToken: string,
  agent: AgentReference,
  before: string | null,
): Promise<Management> {
  const [access, steps, oauth] = await Promise.all([
    loadAgentAccess(accessToken, agent, before),
    loadConnectionSteps(accessToken, agent),
    loadMuseOAuthDetails(accessToken),
  ]);
  return { access, steps, oauth };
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
  let work: Extra<WorkPage>;
  let management: Management | null;
  try {
    link = (await loadAgentLinks(accessToken)).find(
      (candidate) =>
        candidate.agentId === agent.agentId &&
        candidate.organizationId === agent.organizationId &&
        candidate.provider === MUSE_PROVIDER,
    );
    if (!link) notFound();
    [exchange, work, management] = await Promise.all([
      loadExchange(accessToken, agent),
      loadWork(accessToken, { agentId: agent.agentId }),
      link.canManage ? loadManagement(accessToken, agent, before) : null,
    ]);
  } catch (error) {
    unstable_rethrow(error);
    return (
      <Alert role="alert">
        <AlertTitle>This agent could not be loaded</AlertTitle>
        <p>{describeFailure(error)}</p>
        <RetryNotice />
      </Alert>
    );
  }

  const now = new Date();
  const path = `/integrations/muse/${link.organizationId}/${link.agentId}`;
  const liveToken = management?.access.credentials.some((item) => isLiveAccess(item, now)) ?? false;
  const liveGrant = management?.access.grants.some((item) => isLiveAccess(item, now)) ?? false;
  const method: MuseAuthMethod = asked ?? (liveToken && !liveGrant ? 'token' : 'oauth');
  // The newest one decides, because replacing keeps its permissions.
  const canKeep = management?.access.credentials[0]?.revokedAt === null;

  const view = museStatus(link);

  return (
    <>
      <PageHero
        back={{ href: '/integrations/muse', label: 'All Muse agents' }}
        title={link.agentName}
        provider={MUSE_PROVIDER}
        connected={view.variant === 'live'}
      >
        Muse AI, {link.organizationName}
      </PageHero>
      <LiveUpdates {...agent} />
      <StatusCard link={link} view={view} />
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
      <WorkSection name={link.agentName} provider={MUSE_PROVIDER} work={work} />
      <Exchange agent={agent} agentName={link.agentName} exchange={exchange} scopes={link.scopes} />
      {management ? (
        <>
          <TryIt
            name="Muse"
            hint="Paste these into your Muse chat."
            prompts={TEST_PROMPTS}
            scopes={link.scopes}
          />
          <ConnectionLog steps={management.steps} />
          <ActivityHistory
            path={path}
            activity={management.access.activity}
            nextBefore={management.access.nextBefore}
            newest={before === null}
          />
          <SecurityEvents events={management.access.events} />
          <ManageAgent
            agent={agent}
            name={link.agentName}
            hasAccess={liveToken || liveGrant}
            removal="Remove the connector in Muse too, under Settings, Connectors."
          >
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
          </ManageAgent>
        </>
      ) : (
        <p className="text-sm">
          Owners and admins of {link.organizationName} can manage this connection.
        </p>
      )}
    </>
  );
}
