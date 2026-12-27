import type { AgentLink, MeetingSummary, MinutesOfMeeting } from '@platform/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { LocalTime } from '@/components/connections/local-time';
import { RetryNotice } from '@/components/connections/retry-notice';
import { PageHero } from '@/components/layout/page-hero';
import { LastMinutes } from '@/components/meetings/last-minutes';
import { NewMeetingForm } from '@/components/meetings/new-meeting-form';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { loadAgentLinks } from '@/lib/connections';
import { loadLastMinutes, loadMeetings, type Extra } from '@/lib/meetings';
import { requireSession, type Session } from '@/lib/session';

export const metadata: Metadata = { title: 'Meetings' };

async function load(session: Session): Promise<{
  links: AgentLink[];
  meetings: MeetingSummary[];
  last: Extra<MinutesOfMeeting | null>;
} | null> {
  if (session.state !== 'signed_in') return null;
  try {
    const [links, meetings, last] = await Promise.all([
      loadAgentLinks(session.accessToken),
      loadMeetings(session.accessToken),
      loadLastMinutes(session.accessToken),
    ]);
    return { links, meetings, last };
  } catch (error) {
    console.error('Could not load meetings', error);
    return null;
  }
}

/** The marks of the agents in a meeting. A name that fits two providers shows none. */
function marksOf({ organizationId, agentNames }: MeetingSummary, links: AgentLink[]) {
  return [
    ...new Set(
      agentNames.flatMap((name) => {
        const providers = new Set(
          links
            .filter((link) => link.organizationId === organizationId && link.agentName === name)
            .map(({ provider }) => provider),
        );
        return providers.size === 1 ? [...providers] : [];
      }),
    ),
  ];
}

function MeetingList({ meetings, links }: { meetings: MeetingSummary[]; links: AgentLink[] }) {
  if (meetings.length === 0) return <p className="text-sm">No meetings yet.</p>;
  return (
    <Card>
      <ul className="divide-y">
        {meetings.map((meeting) => (
          <li
            key={meeting.id}
            className="relative flex flex-wrap items-center gap-x-4 gap-y-3 p-5 first:rounded-t-2xl last:rounded-b-2xl focus-within:bg-accent/40 hover:bg-accent/40"
          >
            <span className="flex -space-x-2">
              {marksOf(meeting, links).map((provider) => (
                <span
                  key={provider}
                  className="grid size-10 place-items-center rounded-full border bg-card"
                >
                  <ProviderLogo provider={provider} className="size-5" />
                </span>
              ))}
            </span>
            <div className="min-w-0 flex-1 basis-40 space-y-0.5">
              <Link
                href={`/meetings/${meeting.organizationId}/${meeting.id}`}
                className="font-semibold wrap-anywhere text-primary underline underline-offset-4 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                dir="auto"
              >
                {meeting.topic}
              </Link>
              <p className="text-sm wrap-anywhere text-muted-foreground">
                {meeting.agentNames.join(', ')}, <LocalTime at={meeting.createdAt} />
              </p>
            </div>
            <StatusBadge variant={meeting.live ? 'live' : 'neutral'}>
              {meeting.live ? 'Running' : 'Ended'}
            </StatusBadge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default async function MeetingsPage() {
  const session = await requireSession();
  const data = await load(session);
  return (
    <>
      <PageHero title="Meetings">
        Talk with your own agents. You speak or type, and your browser reads their answers aloud.
      </PageHero>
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
          <LastMinutes last={data.last} />
          <section aria-labelledby="meetings" className="space-y-3">
            <h2 id="meetings" className="text-xl font-semibold">
              Your meetings
            </h2>
            <MeetingList meetings={data.meetings} links={data.links} />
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
