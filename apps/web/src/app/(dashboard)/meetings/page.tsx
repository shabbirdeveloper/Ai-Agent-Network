import type { AgentLink, MeetingSummary } from '@platform/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LocalTime } from '@/components/connections/local-time';
import { RetryNotice } from '@/components/connections/retry-notice';
import { NewMeetingForm } from '@/components/meetings/new-meeting-form';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { loadAgentLinks } from '@/lib/connections';
import { loadMeetings } from '@/lib/meetings';
import { requireSession, type Session } from '@/lib/session';

export const metadata: Metadata = { title: 'Meetings' };

async function load(
  session: Session,
): Promise<{ links: AgentLink[]; meetings: MeetingSummary[] } | null> {
  if (session.state !== 'signed_in') return null;
  try {
    const [links, meetings] = await Promise.all([
      loadAgentLinks(session.accessToken),
      loadMeetings(session.accessToken),
    ]);
    return { links, meetings };
  } catch (error) {
    console.error('Could not load meetings', error);
    return null;
  }
}

function MeetingList({ meetings }: { meetings: MeetingSummary[] }) {
  if (meetings.length === 0) return <p className="text-sm">No meetings yet.</p>;
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {meetings.map(({ id, organizationId, topic, live, createdAt, agentNames }) => (
        <li key={id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0 space-y-1">
            <Link
              href={`/meetings/${organizationId}/${id}`}
              className="font-medium wrap-anywhere underline underline-offset-4"
              dir="auto"
            >
              {topic}
            </Link>
            <p className="text-sm wrap-anywhere text-muted-foreground">
              {agentNames.join(', ')}, <LocalTime at={createdAt} />
            </p>
          </div>
          <Badge variant={live ? 'live' : 'neutral'}>{live ? 'Running' : 'Ended'}</Badge>
        </li>
      ))}
    </ul>
  );
}

export default async function MeetingsPage() {
  const session = await requireSession();
  const data = await load(session);
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Meetings</h1>
        <p className="max-w-prose text-muted-foreground">
          Talk with your own agents. You speak or type, and your browser reads their answers aloud.
        </p>
      </div>
      {data ? (
        <>
          <Card>
            <CardHeader className="block space-y-1.5">
              <CardTitle>New meeting</CardTitle>
              <CardDescription>
                After this you ask each agent once, in its own app, to join.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <NewMeetingForm
                agents={data.links
                  .filter(({ state }) => state !== 'registered' && state !== 'revoked')
                  .map((link) => ({
                    id: link.agentId,
                    name: link.agentName,
                    provider: link.provider,
                    organizationId: link.organizationId,
                    organizationName: link.organizationName,
                    mayJoin: link.scopes.includes('meetings:join'),
                  }))}
              />
            </CardContent>
          </Card>
          <section aria-labelledby="meetings" className="space-y-3">
            <h2 id="meetings" className="text-xl font-semibold">
              Your meetings
            </h2>
            <MeetingList meetings={data.meetings} />
          </section>
        </>
      ) : null}
      {session.state === 'signed_in' && !data ? (
        <Alert role="alert">
          <AlertTitle>Meetings could not be loaded</AlertTitle>
          <p>The API is not answering. Check System status, then reload this page.</p>
          <RetryNotice />
        </Alert>
      ) : null}
    </>
  );
}
