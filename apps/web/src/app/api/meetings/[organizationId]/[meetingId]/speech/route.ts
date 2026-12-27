import { speechRequestSchema } from '@platform/contracts';
import { ApiError } from '@/lib/api-client';
import { readLiveSession } from '@/lib/live';
import { loadSpokenPart, meetingReference } from '@/lib/meetings';

const HEADERS = { 'Cache-Control': 'no-store' };
const refuse = (status: number) => new Response(null, { status, headers: HEADERS });

/** The sound of one piece of what an agent said. The key for the voice service stays in the API. */
export async function POST(
  request: Request,
  context: RouteContext<'/api/meetings/[organizationId]/[meetingId]/speech'>,
) {
  const session = await readLiveSession();
  if (!session) return refuse(401);
  const meeting = meetingReference.safeParse(await context.params);
  const wanted = speechRequestSchema.safeParse(await request.json().catch(() => null));
  if (!meeting.success || !wanted.success) return refuse(400);
  try {
    const sound = await loadSpokenPart(session.accessToken, meeting.data, wanted.data);
    return new Response(sound, { headers: { ...HEADERS, 'Content-Type': 'audio/mpeg' } });
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return refuse(error.status);
    console.error('Could not load speech', error);
    return refuse(503);
  }
}
