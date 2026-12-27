import type {
  AgentConnection,
  AgentExchange,
  AgentLink,
  ConnectionStep,
} from '@platform/contracts';
import { connectionProof } from '@platform/integration';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { ActivityHistory, SecurityEvents } from '@/components/connections/agent-history';
import { RetryNotice } from '@/components/connections/retry-notice';
import { ConnectionLog } from '@/components/integrations/connection-log';
import { Exchange } from '@/components/integrations/exchange';
import { guidedStatus } from '@/components/integrations/guided-status';
import { LiveUpdates } from '@/components/integrations/live-updates';
import { ManageAgent } from '@/components/integrations/manage-agent';
import { SignInWizard } from '@/components/integrations/sign-in-wizard';
import { StatusCard } from '@/components/integrations/status-card';
import { TryIt } from '@/components/integrations/try-it';
import { isLiveAccess } from '@/components/integrations/wizard-steps';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { describeFailure } from '@/lib/api-client';
import {
  loadAgentAccess,
  loadAgentLinks,
  mcpEndpoint,
  type AgentAccess,
  type AgentReference,
} from '@/lib/connections';
import { INTEGRATION_PATHS, findGuide } from '@/lib/integration-guides';
import { loadAgentConnections, loadConnectionSteps, loadExchange } from '@/lib/integrations';
import { requireSession } from '@/lib/session';

const pageParams = z.object({
  integration: z.string(),
  organizationId: z.uuid(),
  agentId: z.uuid(),
});
const pageQuery = z.object({ before: z.uuid().optional().catch(undefined) });

interface IntegrationAgentPageProps {
  params: Promise<{ integration: string; organizationId: string; agentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: IntegrationAgentPageProps): Promise<Metadata> {
  const guide = findGuide((await params).integration);
  return guide ? { title: `${guide.name} connection` } : {};
}

interface Management {
  access: AgentAccess;
  steps: ConnectionStep[];
}

async function loadManagement(
  accessToken: string,
  agent: AgentReference,
  before: string | null,
): Promise<Management> {
  const [access, steps] = await Promise.all([
    loadAgentAccess(accessToken, agent, before),
    loadConnectionSteps(accessToken, agent),
  ]);
  return { access, steps };
}

export default async function IntegrationAgentPage({
  params,
  searchParams,
}: IntegrationAgentPageProps) {
  const session = await requireSession();
  const parsed = pageParams.safeParse(await params);
  if (session.state !== 'signed_in' || !parsed.success) notFound();
  const { accessToken } = session;
  const { integration, ...agent } = parsed.data;
  const guide = findGuide(integration);
  if (!guide) notFound();
  const { before = null } = pageQuery.parse(await searchParams);

  let link: AgentLink | undefined;
  let connection: AgentConnection | undefined;
  let exchange: AgentExchange;
  let management: Management | null;
  try {
    const [links, connections] = await Promise.all([
      loadAgentLinks(accessToken),
      loadAgentConnections(accessToken),
    ]);
    link = links.find(
      (candidate) =>
        candidate.agentId === agent.agentId &&
        candidate.organizationId === agent.organizationId &&
        candidate.provider === guide.provider,
    );
    if (!link) notFound();
    connection = connections.find(({ agentId }) => agentId === agent.agentId);
    [exchange, management] = await Promise.all([
      loadExchange(accessToken, agent),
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
  const listPath = INTEGRATION_PATHS[guide.provider];
  const path = `${listPath}/${link.organizationId}/${link.agentId}`;
  const hasAccess = management
    ? [...management.access.grants, ...management.access.credentials].some((item) =>
        isLiveAccess(item, now),
      )
    : false;

  return (
    <>
      <div className="space-y-2">
        <p className="text-sm">
          <Link href={listPath} className="font-medium text-primary underline">
            All {guide.name} agents
          </Link>
        </p>
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">{link.agentName}</h1>
        <p className="wrap-anywhere text-muted-foreground">
          {guide.name}, {link.organizationName}
        </p>
        <LiveUpdates {...agent} />
      </div>
      <StatusCard link={link} view={guidedStatus(guide, link, connection)} />
      <p className="max-w-prose text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{guide.limit.title}.</span> {guide.limit.text}
      </p>
      {management ? (
        <SignInWizard
          guide={guide}
          link={link}
          verified={connectionProof(link, connection) === 'provider'}
          endpoint={mcpEndpoint()}
          grants={management.access.grants}
          steps={management.steps}
          now={now}
        />
      ) : null}
      <Exchange agent={agent} agentName={link.agentName} exchange={exchange} scopes={link.scopes} />
      {management ? (
        <>
          <TryIt
            name={guide.name}
            hint={guide.promptHint}
            prompts={guide.prompts}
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
            hasAccess={hasAccess}
            removal={guide.removal}
          />
        </>
      ) : (
        <p className="text-sm">
          Owners and admins of {link.organizationName} can manage this connection.
        </p>
      )}
    </>
  );
}
