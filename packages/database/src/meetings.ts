import {
  DISCUSSION_ROUNDS,
  meetingSchema,
  type AgentProvider,
  type CreateMeetingInput,
  type MeetingAction,
  type MeetingSummary,
  type MeetingTurnKind,
} from '@platform/contracts';
import type { Database, Queryable } from './database.js';
import { ToolRefusal, type CallerProof } from './tool-calls.js';

const participantStates = meetingSchema.pick({ participants: true });

export async function createMeeting(
  tx: Queryable,
  organizationId: string,
  { topic, language, agentIds }: CreateMeetingInput,
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    'select private.create_meeting($1, $2, $3, $4) as id',
    [organizationId, topic, language, agentIds],
  );
  const [row] = rows;
  if (!row) throw new Error('create_meeting returned nothing');
  return row.id;
}

/** Newest first, from all organizations of the caller. */
export async function listMeetings(tx: Queryable): Promise<MeetingSummary[]> {
  const { rows } = await tx.query<{
    id: string;
    organization_id: string;
    topic: string;
    live: boolean;
    created_at: Date;
    agent_names: string[];
  }>('select * from private.list_meetings()');
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    topic: row.topic,
    live: row.live,
    createdAt: row.created_at.toISOString(),
    agentNames: row.agent_names,
  }));
}

/** The raw state of a meeting. Null when the caller cannot see it. */
export async function readMeeting(
  tx: Queryable,
  organizationId: string,
  meetingId: string,
  afterSequence: number,
): Promise<unknown> {
  const { rows } = await tx.query<{ meeting: unknown }>(
    'select private.read_meeting($1, $2, $3) as meeting',
    [organizationId, meetingId, afterSequence],
  );
  return rows[0]?.meeting ?? null;
}

/** What the agents of one provider keep from their latest meetings, in all organizations of the caller. */
export async function listMeetingMemory(tx: Queryable, provider: AgentProvider): Promise<unknown> {
  const { rows } = await tx.query<{ memory: unknown }>(
    'select private.list_meeting_memory($1) as memory',
    [provider],
  );
  return rows[0]?.memory ?? [];
}

/** The newest meeting that has ended, with its minutes. Null when there is none. */
export async function readLastMinutes(tx: Queryable): Promise<unknown> {
  const { rows } = await tx.query<{ last: unknown }>('select private.read_last_minutes() as last');
  return rows[0]?.last ?? null;
}

/** Whether at least two agents are there, because one alone cannot discuss. */
async function canDiscuss(tx: Queryable, organizationId: string, meetingId: string) {
  // No entry has this number yet, so only the participants are read.
  const meeting = await readMeeting(tx, organizationId, meetingId, Number.MAX_SAFE_INTEGER);
  const present = participantStates
    .parse(meeting ?? { participants: [] })
    .participants.filter(({ state }) => state !== 'not_joined' && state !== 'gone');
  return present.length > 1;
}

/** What `private.speak_as_person` is asked for. */
interface Turns {
  spoken: string | null;
  kind: MeetingTurnKind;
  agentId: string | null;
  rounds: number;
}

async function turnsFor(
  tx: Queryable,
  organizationId: string,
  meetingId: string,
  input: MeetingAction,
): Promise<Turns> {
  switch (input.action) {
    case 'say': {
      const { text: spoken, agentId, rounds = DISCUSSION_ROUNDS } = input;
      return agentId === null && rounds > 1 && (await canDiscuss(tx, organizationId, meetingId))
        ? { spoken, kind: 'discuss', agentId, rounds }
        : { spoken, kind: 'answer', agentId, rounds: 1 };
    }
    case 'discuss':
      return { spoken: null, kind: 'discuss', agentId: null, rounds: input.rounds };
    case 'summarize':
      return { spoken: null, kind: 'summary', agentId: input.agentId, rounds: 1 };
    case 'stop':
      // Every call takes back the turns that nobody has begun. No agent has the id of a meeting, so
      // this one gives out no new ones.
      return { spoken: null, kind: 'answer', agentId: meetingId, rounds: 1 };
  }
}

/** Returns how many turns were given, or null when the meeting is over or does not exist. */
export async function actInMeeting(
  tx: Queryable,
  organizationId: string,
  meetingId: string,
  input: MeetingAction,
): Promise<number | null> {
  const { spoken, kind, agentId, rounds } = await turnsFor(tx, organizationId, meetingId, input);
  const { rows } = await tx.query<{ asked: number | null }>(
    'select private.speak_as_person($1, $2, $3, $4, $5, $6) as asked',
    [organizationId, meetingId, spoken, kind, agentId, rounds],
  );
  return rows[0]?.asked ?? null;
}

export async function endMeeting(
  tx: Queryable,
  organizationId: string,
  meetingId: string,
): Promise<boolean> {
  const { rows } = await tx.query<{ ended: boolean }>(
    'select private.end_meeting($1, $2) as ended',
    [organizationId, meetingId],
  );
  return rows[0]?.ended ?? false;
}

/**
 * Where a waiting agent stands in a meeting. Checks its access again. Requires the agent_gateway
 * role.
 */
export async function pollMeeting(
  database: Database,
  { keyId, secretHash }: CallerProof,
  resource: string,
  meetingId: string,
): Promise<unknown> {
  const state = await database.transaction(async (tx) => {
    const { rows } = await tx.query<{ state: unknown }>(
      'select private.poll_meeting($1, $2, $3, $4) as state',
      [keyId, secretHash, resource, meetingId],
    );
    return rows[0]?.state ?? null;
  });
  if (state === null) throw new ToolRefusal('unauthorized');
  return state;
}
