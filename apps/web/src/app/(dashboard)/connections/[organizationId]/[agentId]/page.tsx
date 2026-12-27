import { PROVIDER_CATALOG, type AgentLink } from '@platform/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { AgentAccessSection } from '@/components/connections/agent-access';
import { ActivityHistory, SecurityEvents } from '@/components/connections/agent-history';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { STATE_LABELS } from '@/components/connections/labels';
import { LocalTime } from '@/components/connections/local-time';
import { RetryNotice } from '@/components/connections/retry-notice';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { describeFailure } from '@/lib/api-client';
import { loadAgentAccess, loadAgentLinks, type AgentAccess } from '@/lib/connections';
import { requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'Agent connection' };

const pageParams = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const pageQuery = z.object({ before: z.uuid().optional() });

interface AgentConnectionPageProps {
  params: Promise<{ organizationId: string; agentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const None = () => <span>None yet</span>;

function StateCard({ link }: { link: AgentLink }) {
  const { label, variant, meaning } = STATE_LABELS[link.state];
  const { verifiedAt, lastSuccess, reportedStatus } = link;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Verification</CardTitle>
          <CardDescription>{meaning}</CardDescription>
        </div>
        <Badge variant={variant}>{label}</Badge>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-medium">Last accepted sign-in</dt>
            <dd className="text-muted-foreground">
              {verifiedAt ? <LocalTime at={verifiedAt} /> : <None />}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Last successful tool call</dt>
            <dd className="text-muted-foreground">
              {lastSuccess ? (
                <>
                  <code>{lastSuccess.tool}</code>, <LocalTime at={lastSuccess.at} />
                </>
              ) : (
                <None />
              )}
            </dd>
          </div>
          <div>
            <dt className="font-medium">What the agent says</dt>
            <dd className="wrap-anywhere text-muted-foreground">
              {reportedStatus ? (
                <>
                  “{reportedStatus.state}
                  {reportedStatus.note ? `: ${reportedStatus.note}` : ''}”,{' '}
                  <LocalTime at={reportedStatus.reportedAt} />. Not checked.
                </>
              ) : (
                <None />
              )}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export default async function AgentConnectionPage({
  params,
  searchParams,
}: AgentConnectionPageProps) {
  const session = await requireSession();
  const agent = pageParams.safeParse(await params);
  if (session.state !== 'signed_in' || !agent.success) notFound();
  const before = pageQuery.safeParse(await searchParams).data?.before ?? null;

  let link: AgentLink | undefined;
  let access: AgentAccess | null = null;
  try {
    const links = await loadAgentLinks(session.accessToken);
    link = links.find(
      ({ agentId, organizationId }) =>
        agentId === agent.data.agentId && organizationId === agent.data.organizationId,
    );
    if (link?.canManage) {
      access = await loadAgentAccess(session.accessToken, agent.data, before);
    }
  } catch (error) {
    return (
      <Alert role="alert">
        <AlertTitle>This agent could not be loaded</AlertTitle>
        <p>{describeFailure(error)}</p>
        <RetryNotice />
      </Alert>
    );
  }
  if (!link) notFound();

  const path = `/connections/${link.organizationId}/${link.agentId}`;
  return (
    <>
      <AutoRefresh />
      <div className="space-y-2">
        <p className="text-sm">
          <Link href="/connections" className="font-medium text-primary underline">
            All connections
          </Link>
        </p>
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">{link.agentName}</h1>
        <p className="wrap-anywhere text-muted-foreground">
          {PROVIDER_CATALOG[link.provider].name}, {link.organizationName}
        </p>
      </div>
      <StateCard link={link} />
      {access ? (
        <>
          <AgentAccessSection
            agent={agent.data}
            grants={access.grants}
            credentials={access.credentials}
            now={new Date()}
          />
          <ActivityHistory
            path={path}
            activity={access.activity}
            nextBefore={access.nextBefore}
            newest={before === null}
          />
          <SecurityEvents events={access.events} />
        </>
      ) : (
        <p className="text-sm">
          Owners and admins of {link.organizationName} can see this agent’s access and activity.
        </p>
      )}
    </>
  );
}
