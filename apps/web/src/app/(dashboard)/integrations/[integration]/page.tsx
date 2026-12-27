import type { AgentConnection, AgentLink, Organization } from '@platform/contracts';
import { connectionProof, type IntegrationGuide } from '@platform/integration';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { RetryNotice } from '@/components/connections/retry-notice';
import { AgentList } from '@/components/integrations/agent-list';
import { guidedStatus } from '@/components/integrations/guided-status';
import { ProviderInfo } from '@/components/integrations/provider-info';
import { RegisterCard } from '@/components/integrations/register-card';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { loadManagedOrganizations } from '@/lib/agent-management';
import { loadAgentLinks } from '@/lib/connections';
import { INTEGRATION_PATHS, findGuide } from '@/lib/integration-guides';
import { loadAgentConnections } from '@/lib/integrations';
import { requireSession, type Session } from '@/lib/session';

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
}

async function load(session: Session, guide: IntegrationGuide): Promise<IntegrationData | null> {
  if (session.state !== 'signed_in') return null;
  try {
    const [links, connections, organizations] = await Promise.all([
      loadAgentLinks(session.accessToken),
      loadAgentConnections(session.accessToken),
      loadManagedOrganizations(session.accessToken),
    ]);
    const agents = links
      .filter(({ provider }) => provider === guide.provider)
      .map((link) => ({
        link,
        connection: connections.find(({ agentId }) => agentId === link.agentId),
      }));
    return { agents, organizations };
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
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{name}</h1>
        <p className="max-w-prose text-muted-foreground">{guide.intro}</p>
      </div>
      {data && data.agents.length > 0 ? (
        <AgentList
          title={`Your ${name} agents`}
          path={INTEGRATION_PATHS[provider]}
          agents={data.agents.map(({ link, connection }) => ({
            link,
            view: guidedStatus(guide, link, connection),
          }))}
        />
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
