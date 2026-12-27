import 'server-only';
import { REALTIME_SUBSCRIBE_STATES, createClient } from '@supabase/supabase-js';
import { webEnvironment } from './env';
import { createSupabaseClient } from './supabase/server';

/** Tables whose changes a page about an agent shows. Row level security applies to each event. */
const TABLES = [
  'agents',
  'agent_connections',
  'connection_steps',
  'messages',
  'security_events',
  'task_results',
  'tasks',
  'tool_invocations',
] as const;

const HEARTBEAT_MS = 25_000;
/** Shorter than the time a hosting platform lets one response run. The browser then reconnects. */
const LIFETIME_MS = 270_000;
const STREAMS_PER_PERSON = 6;

export interface LiveSession {
  userId: string;
  accessToken: string;
  /** Seconds since 1970. */
  expiresAt: number;
}

/** The signed-in person, or null. Unlike requireSession it never redirects. */
export async function readLiveSession(): Promise<LiveSession | null> {
  const client = await createSupabaseClient();
  if (!client) return null;
  const { data: verified } = await client.auth.getClaims();
  const { data: stored } = await client.auth.getSession();
  if (!verified || !stored.session) return null;
  return {
    userId: verified.claims.sub,
    accessToken: stored.session.access_token,
    expiresAt: verified.claims.exp,
  };
}

/**
 * Listens as the person, so Supabase Realtime sends only rows that person may read. DELETE events
 * are not checked by row level security, so they are not asked for.
 */
function listen(
  { accessToken }: LiveSession,
  organizationId: string,
  onChange: () => void,
  onStatus: (ready: boolean) => void,
): () => void {
  const { supabase } = webEnvironment();
  if (!supabase) throw new Error('Supabase is not configured');
  const client = createClient(supabase.url, supabase.publishableKey, {
    accessToken: () => Promise.resolve(accessToken),
  });
  let channel = client.channel(`organization:${organizationId}`);
  for (const table of TABLES) {
    const filter = `organization_id=eq.${organizationId}`;
    channel = channel
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, onChange)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter }, onChange);
  }
  // "SUBSCRIBED" only means that the channel is open. This says that changes will arrive.
  channel.on('system', {}, ({ extension, status }: { extension?: string; status?: string }) => {
    if (extension === 'postgres_changes') onStatus(status === 'ok');
  });
  let stopped = false;
  // The token has to be set first. Otherwise the channel joins as an anonymous visitor.
  client.realtime.setAuth().then(
    () => {
      if (stopped) return;
      channel.subscribe((status) => {
        if (status !== REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) onStatus(false);
      });
    },
    () => {
      onStatus(false);
    },
  );
  return () => {
    stopped = true;
    void client.removeAllChannels();
  };
}

const openStreams = new Map<string, number>();

/** Null when the person already has too many pages listening on this server. */
export function liveStream(
  session: LiveSession,
  organizationId: string,
  signal: AbortSignal,
  subscribe: typeof listen = listen,
): ReadableStream<Uint8Array> | null {
  const open = openStreams.get(session.userId) ?? 0;
  if (open >= STREAMS_PER_PERSON) return null;
  openStreams.set(session.userId, open + 1);

  const encoder = new TextEncoder();
  let stop: () => void = () => undefined;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let ended = false as boolean;
      let unsubscribe: () => void = () => undefined;
      // Only the name of the event is sent. The page then loads its data through the API.
      const send = (text: string) => {
        if (!ended) controller.enqueue(encoder.encode(text));
      };
      const lifetime = Math.min(LIFETIME_MS, session.expiresAt * 1_000 - Date.now());
      const heartbeat = setInterval(() => {
        send(': still here\n\n');
      }, HEARTBEAT_MS);
      const end = setTimeout(
        () => {
          stop();
        },
        Math.max(lifetime, 0),
      );
      stop = () => {
        if (ended) return;
        ended = true;
        clearInterval(heartbeat);
        clearTimeout(end);
        signal.removeEventListener('abort', stop);
        unsubscribe();
        const left = (openStreams.get(session.userId) ?? 1) - 1;
        if (left > 0) openStreams.set(session.userId, left);
        else openStreams.delete(session.userId);
        try {
          controller.close();
        } catch {
          // The browser had already closed it.
        }
      };
      signal.addEventListener('abort', stop);
      unsubscribe = subscribe(
        session,
        organizationId,
        () => {
          send('event: changed\ndata: 1\n\n');
        },
        (ready) => {
          if (ready) send('event: ready\ndata: 1\n\n');
          else stop();
        },
      );
      if (signal.aborted) stop();
      // Listening can fail before there is anything to unsubscribe from.
      if (ended) unsubscribe();
    },
    cancel() {
      stop();
    },
  });
}
