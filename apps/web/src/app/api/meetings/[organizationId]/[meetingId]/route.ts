import { z } from 'zod';
import { ApiError } from '@/lib/api-client';
import { readLiveSession } from '@/lib/live';
import { loadMeeting, meetingReference } from '@/lib/meetings';

const after = z.coerce.number().int().min(0);
const HEADERS = { 'Cache-Control': 'no-store' };
const refuse = (status: number) => new Response(null, { status, headers: HEADERS });

/** The state of a meeting and what was said since the given entry, for the open meeting page. */
export async function GET(
  request: Request,
  context: RouteContext<'/api/meetings/[organizationId]/[meetingId]'>,
) {
  const session = await readLiveSession();
  if (!session) return refuse(401);
  const meeting = meetingReference.safeParse(await context.params);
  const since = after.safeParse(new URL(request.url).searchParams.get('after') ?? 0);
  if (!meeting.success || !since.success) return refuse(400);
  try {
    return Response.json(await loadMeeting(session.accessToken, meeting.data, since.data), {
      headers: HEADERS,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return refuse(error.status);
    console.error('Could not load a meeting', error);
    return refuse(503);
  }
}
