import type { Metadata } from 'next';
import { AgentHub } from '@/components/agents/agent-hub';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { webEnvironment } from '@/lib/env';
import { getAgentOverview } from '@/lib/platform-api';
import { requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'Agents' };

export default async function AgentsPage() {
  const { cards, statusLoaded } = await getAgentOverview(await requireSession());
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Agents</h1>
        <p className="max-w-prose text-muted-foreground">
          An agent shows as connected only after it has signed in here and that sign-in has been
          verified. Connecting these agents is not available yet.
        </p>
      </div>
      {statusLoaded ? null : (
        <Alert role="alert">
          <AlertTitle>Connection status could not be loaded</AlertTitle>
          <p>Agents are shown as disconnected until the API answers. Check System status.</p>
        </Alert>
      )}
      <AgentHub appName={webEnvironment().appName} cards={cards} />
    </>
  );
}
