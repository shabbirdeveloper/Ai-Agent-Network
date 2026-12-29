import type { AgentLink, MeetingMemory, Organization, WorkPage } from '@platform/contracts';
import { MUSE_PROVIDER, isRealConnection } from '@platform/muse';
import type { Metadata } from 'next';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { RetryNotice } from '@/components/connections/retry-notice';
import { AgentList } from '@/components/integrations/agent-list';
import { ProviderInfo } from '@/components/integrations/provider-info';
import { RegisterCard } from '@/components/integrations/register-card';
import { PageHero } from '@/components/layout/page-hero';
import { MeetingMemorySection } from '@/components/meetings/meeting-memory';
import { museStatus } from '@/components/muse/status';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { WorkSection } from '@/components/work/work-section';
import { loadManagedOrganizations } from '@/lib/agent-management';
import { loadAgentLinks } from '@/lib/connections';
import { INTEGRATION_PATHS } from '@/lib/integration-guides';
import { loadMeetingMemory, type Extra } from '@/lib/meetings';
import { requireSession, type Session } from '@/lib/session';
import { loadWork } from '@/lib/work';

export const metadata: Metadata = { title: 'Muse AI' };

async function load(session: Session): Promise<{
  links: AgentLink[];
  organizations: Organization[];
  memory: Extra<MeetingMemory[]>;
  work: Extra<WorkPage>;
} | null> {
  if (session.state !== 'signed_in') return null;
  try {
    const [links, organizations, memory, work] = await Promise.all([
      loadAgentLinks(session.accessToken),
      loadManagedOrganizations(session.accessToken),
      loadMeetingMemory(session.accessToken, MUSE_PROVIDER),
      loadWork(session.accessToken, { provider: MUSE_PROVIDER }),
    ]);
    return {
      links: links.filter(({ provider }) => provider === MUSE_PROVIDER),
      organizations,
      memory,
      work,
    };
  } catch (error) {
    console.error('Could not load Muse agents', error);
    return null;
  }
}

export default async function MusePage() {
  const session = await requireSession();
  const data = await load(session);
  return (
    <>
      <PageHero
        title="Muse AI"
        provider={MUSE_PROVIDER}
        connected={data?.links.some(isRealConnection) ?? null}
      >
        Connect the Muse you already use to this platform, and choose exactly what it may do here.
      </PageHero>
      <ProviderInfo
        provider={MUSE_PROVIDER}
        name="Muse"
        callsNote="Muse calls us, never the other way around, and only while you use it or on a schedule that you set in Muse."
        connected={data?.links.some(isRealConnection) ?? false}
      />
      {data ? (
        <>
          <AutoRefresh />
          {data.links.length > 0 ? (
            <>
              <AgentList
                title="Your Muse agents"
                path={INTEGRATION_PATHS[MUSE_PROVIDER]}
                agents={data.links.map((link) => ({ link, view: museStatus(link) }))}
              />
              <WorkSection name="Muse" provider={MUSE_PROVIDER} work={data.work} />
              <MeetingMemorySection name="Muse" memory={data.memory} />
            </>
          ) : null}
          <RegisterCard
            provider={MUSE_PROVIDER}
            title="Connect a Muse agent"
            defaultName="My Muse"
            organizations={data.organizations}
          />
        </>
      ) : null}
      {session.state === 'signed_in' && !data ? (
        <Alert role="alert">
          <AlertTitle>Muse agents could not be loaded</AlertTitle>
          <p>The API is not answering. Check System status, then reload this page.</p>
          <RetryNotice />
        </Alert>
      ) : null}
    </>
  );
}
