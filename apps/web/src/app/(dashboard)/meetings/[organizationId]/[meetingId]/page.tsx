import type { AgentLink, Meeting } from '@platform/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MeetingRoom } from '@/components/meetings/meeting-room';
import { ApiError } from '@/lib/api-client';
import { loadAgentLinks } from '@/lib/connections';
import { loadMeeting, meetingReference } from '@/lib/meetings';
import { requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'Meeting' };

export default async function MeetingPage({
  params,
}: PageProps<'/meetings/[organizationId]/[meetingId]'>) {
  const session = await requireSession();
  const reference = meetingReference.safeParse(await params);
  if (!reference.success || session.state !== 'signed_in') notFound();
  let meeting: Meeting;
  let links: AgentLink[];
  try {
    [meeting, links] = await Promise.all([
      loadMeeting(session.accessToken, reference.data, 0),
      loadAgentLinks(session.accessToken),
    ]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  return (
    <>
      <p className="text-sm">
        <Link href="/meetings" className="font-medium text-primary underline">
          All meetings
        </Link>
      </p>
      <MeetingRoom
        initial={meeting}
        withoutPermission={links
          .filter(({ scopes }) => !scopes.includes('meetings:join'))
          .map(({ agentId }) => agentId)}
      />
    </>
  );
}
