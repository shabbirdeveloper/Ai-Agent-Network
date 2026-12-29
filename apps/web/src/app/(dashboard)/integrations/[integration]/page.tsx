import type {
  AgentConnection,
  AgentLink,
  MeetingMemory,
  Organization,
  WorkPage,
} from '@platform/contracts';
import { connectionProof, type IntegrationGuide } from '@platform/integration';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { RetryNotice } from '@/components/connections/retry-notice';
import { AgentList } from '@/components/integrations/agent-list';
import { guidedStatus } from '@/components/integrations/guided-status';
import { ProviderInfo } from '@/components/integrations/provider-info';
import { RegisterCard } from '@/components/integrations/register-card';
import { PageHero } from '@/components/layout/page-hero';
import { MeetingMemorySection } from '@/components/meetings/meeting-memory';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { WorkSection } from '@/components/work/work-section';
import { loadManagedOrganizations } from '@/lib/agent-management';
import { loadAgentLinks } from '@/lib/connections';
import { INTEGRATION_PATHS, findGuide } from '@/lib/integration-guides';
import { loadAgentConnections } from '@/lib/integrations';
import { loadMeetingMemory, type Extra } from '@/lib/meetings';
import { requireSession, type Session } from '@/lib/session';
import { loadWork } from '@/lib/work';

interface IntegrationPageProps {
  params: Promise<{ integration: string }>;
}

export async function generateMetadata({ params }: IntegrationPageProps): Promise<Metadata> {
  const guide = findGuide((await params).integration);
  return guide ? { title: guide.name } : {};
}

interface IntegrationData {
  agents: { link: AgentLink; connection: AgentConnection | undefined }[];
  organizations: Organization[];
  memory: Extra<MeetingMemory[]>;
  work: Extra<WorkPage>;
}

async function load(session: Session, guide: IntegrationGuide): Promise<IntegrationData | null> {
  if (session.state !== 'signed_in') return null;
  try {
    const [links, connections, organizations, memory, work] = await Promise.all([
      loadAgentLinks(session.accessToken),
      loadAgentConnections(session.accessToken),
      loadManagedOrganizations(session.accessToken),
      loadMeetingMemory(session.accessToken, guide.provider),
      loadWork(session.accessToken, { provider: guide.provider }),
    ]);
    const agents = links
      .filter(({ provider }) => provider === guide.provider)
      .map((link) => ({
        link,
        connection: connections.find(({ agentId }) => agentId === link.agentId),
      }));
    return { agents, organizations, memory, work };
  } catch (error) {
    console.error(`Could not load ${guide.name} agents`, error);
    return null;
  }
}

export default async function IntegrationPage({ params }: IntegrationPageProps) {
  const session = await requireSession();
  const guide = findGuide((await params).integration);
  if (!guide) notFound();
  const { name, provider } = guide;
  const data = await load(session, guide);
  const connected =
    data?.agents.some(({ link, connection }) => connectionProof(link, connection) === 'provider') ??
    false;
  return (
    <>
      <PageHero title={name} provider={provider} connected={data && connected}>
        {guide.intro}
      </PageHero>
      {data && data.agents.length > 0 ? (
        <>
          <AgentList
            title={`Your ${name} agents`}
            path={INTEGRATION_PATHS[provider]}
            agents={data.agents.map(({ link, connection }) => ({
              link,
              view: guidedStatus(guide, link, connection),
            }))}
          />
          <WorkSection name={name} provider={provider} work={data.work} />
          <MeetingMemorySection name={name} memory={data.memory} />
        </>
      ) : null}
      {data ? (
        <>
          <AutoRefresh />
          <RegisterCard
            provider={provider}
            title={`Connect a ${name} agent`}
            defaultName={guide.defaultAgentName}
            organizations={data.organizations}
          />
        </>
      ) : null}
      {session.state === 'signed_in' && !data ? (
        <Alert role="alert">
          <AlertTitle>{name} agents could not be loaded</AlertTitle>
          <p>The API is not answering. Check System status, then reload this page.</p>
          <RetryNotice />
        </Alert>
      ) : null}
      <ProviderInfo
        provider={provider}
        name={name}
        callsNote={guide.callsNote}
        connected={connected}
      >
        <div>
          <p className="font-medium">Before you start</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
            {guide.requirements.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-medium">{guide.limit.title}</p>
          <p className="mt-1 text-muted-foreground">{guide.limit.text}</p>
        </div>
      </ProviderInfo>
    </>
  );
}
