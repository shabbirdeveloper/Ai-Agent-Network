import { z } from 'zod';
import { loadAgentLinks } from '@/lib/connections';
import { liveStream, readLiveSession } from '@/lib/live';

export const maxDuration = 300;

const query = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const refuse = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/** Tells an open page that something about its agent changed. It carries no data itself. */
export async function GET(request: Request) {
  const session = await readLiveSession();
  if (!session) return refuse(401);
  const target = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!target.success) return refuse(400);
  const { organizationId, agentId } = target.data;

  let visible: boolean;
  try {
    visible = (await loadAgentLinks(session.accessToken)).some(
      (link) => link.agentId === agentId && link.organizationId === organizationId,
    );
  } catch (error) {
    console.error('Could not check who may listen', error);
    return refuse(503);
  }
  if (!visible) return refuse(404);

  const stream = liveStream(session, organizationId, request.signal);
  if (!stream) return refuse(429);
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
