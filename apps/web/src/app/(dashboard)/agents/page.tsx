import { Mic } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ConnectAgent } from '@/components/agents/connect-agent';
import { AgentHub } from '@/components/agents/agent-hub';
import { ProviderFacts } from '@/components/agents/provider-facts';
import { RegisteredAgents } from '@/components/agents/registered-agents';
import { RetryNotice } from '@/components/connections/retry-notice';
import { Stage } from '@/components/layout/stage';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { webEnvironment } from '@/lib/env';
import { loadManagedOrganizations } from '@/lib/agent-management';
import { getAgentOverview } from '@/lib/platform-api';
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
      <Stage wide>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-6 lg:mb-10">
          <div className="space-y-3">
            <h1 className="text-5xl leading-none font-bold tracking-tight md:text-6xl">Agents</h1>
            <p className="max-w-prose text-hub-muted">
              An agent shows as connected only after its provider’s own service has signed in here
              and that sign-in has been verified.
            </p>
          </div>
          {session.state === 'signed_in' ? (
            <Link
              href="/meetings"
              className="inline-flex min-h-12 items-center gap-2.5 rounded-full bg-gold px-6 font-semibold text-hub-to transition-colors hover:bg-hub-foreground focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-gold"
            >
              <Mic aria-hidden="true" className="size-5" />
              Start a meeting
            </Link>
          ) : null}
        </div>
        {statusLoaded ? null : (
          <Alert role="alert" className="mb-8">
            <AlertTitle>Connection status could not be loaded</AlertTitle>
            <p>Agents are shown as disconnected until the API answers. Check System status.</p>
            <RetryNotice />
          </Alert>
        )}
        <AgentHub appName={appName} appLogo={appLogo} cards={cards} />
      </Stage>
      <ProviderFacts cards={cards} />
      {organizations && statusLoaded ? (
        <>
          <RegisteredAgents agents={agents} />
          <ConnectAgent organizations={await organizations} />
        </>
      ) : null}
    </>
  );
}
