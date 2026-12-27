import type { AgentLink, ApprovalRequest } from '@platform/contracts';
import type { Metadata } from 'next';
import { AgentLinks } from '@/components/connections/agent-links';
import { ApprovalRequests } from '@/components/connections/approval-requests';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { EndpointCard } from '@/components/connections/endpoint-card';
import { REFRESH_SECONDS } from '@/components/connections/labels';
import { RetryNotice } from '@/components/connections/retry-notice';
import { SetupInstructions } from '@/components/connections/setup-instructions';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { loadAgentLinks, loadApprovalRequests, mcpEndpoint } from '@/lib/connections';
import { isLoopback } from '@/lib/loopback';
import { getMcpReadiness } from '@/lib/platform-api';
import { requireSession, type Session } from '@/lib/session';

export const metadata: Metadata = { title: 'Connections' };

async function loadAgents(
  session: Session,
): Promise<{ links: AgentLink[]; requests: ApprovalRequest[] } | null> {
  if (session.state !== 'signed_in') return null;
  try {
    const [links, requests] = await Promise.all([
      loadAgentLinks(session.accessToken),
      loadApprovalRequests(session.accessToken),
    ]);
    return { links, requests };
  } catch (error) {
    console.error('Could not load connections', error);
    return null;
  }
}

export default async function ConnectionsPage() {
  const session = await requireSession();
  // Not awaited: a sleeping MCP server should not hold back the rest of the page.
  const readiness = getMcpReadiness();
  const agents = await loadAgents(session);
  const endpoint = mcpEndpoint();
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Connections</h1>
        <p className="max-w-prose text-muted-foreground">
          Which agents can use the MCP server, what they may do and what they did.
          {agents ? ` Updates every ${REFRESH_SECONDS} seconds.` : ''}
        </p>
      </div>
      <EndpointCard endpoint={endpoint} loopback={isLoopback(endpoint)} readiness={readiness} />
      {agents ? (
        <>
          <AutoRefresh />
          <ApprovalRequests requests={agents.requests} />
          <AgentLinks links={agents.links} />
        </>
      ) : null}
      {session.state === 'signed_in' && !agents ? (
        <Alert role="alert">
          <AlertTitle>Agents could not be loaded</AlertTitle>
          <p>The API is not answering. Check System status, then reload this page.</p>
          <RetryNotice />
        </Alert>
      ) : null}
      <SetupInstructions endpoint={endpoint} />
    </>
  );
}
