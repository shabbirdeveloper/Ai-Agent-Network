import type { Metadata } from 'next';
import { ConnectAgent } from '@/components/agents/connect-agent';
import { RegisteredAgents } from '@/components/agents/registered-agents';
import { AgentViews } from '@/components/agents/views/agent-views';
import { RetryNotice } from '@/components/connections/retry-notice';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { webEnvironment } from '@/lib/env';
import { loadManagedOrganizations } from '@/lib/agent-management';
import { getAgentOverview } from '@/lib/platform-api';
import { providerView } from '@/lib/provider-views';
import { requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'Agents' };

export default async function AgentsPage() {
  const session = await requireSession();
  const { appName, appLogo } = webEnvironment();
  // Started before the overview is awaited, so that the two do not wait for each other.
  const organizations =
    session.state === 'signed_in' ? loadManagedOrganizations(session.accessToken) : null;
  // A failure still surfaces where the result is awaited. This only covers never getting there.
  organizations?.catch(() => undefined);
  const { cards, agents, statusLoaded } = await getAgentOverview(session);
  return (
    <>
      <AgentViews
        appName={appName}
        appLogo={appLogo}
        views={cards.map(providerView)}
        signedIn={session.state === 'signed_in'}
        notice={
          statusLoaded ? null : (
            <Alert role="alert" className="relative mb-8">
              <AlertTitle>Connection status could not be loaded</AlertTitle>
              <p>Agents are shown as disconnected until the API answers. Check System status.</p>
              <RetryNotice />
            </Alert>
          )
        }
      />
      <p className="max-w-prose text-sm text-muted-foreground">
        An agent shows as connected only after its provider’s own service has signed in here and
        that sign-in has been verified.
      </p>
      {organizations && statusLoaded ? (
        <>
          <RegisteredAgents agents={agents} />
          <ConnectAgent organizations={await organizations} />
        </>
      ) : null}
    </>
  );
}
