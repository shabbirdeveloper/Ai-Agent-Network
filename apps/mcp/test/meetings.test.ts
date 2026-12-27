import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { meetingSchema, type AgentScope, type MeetingAction } from '@platform/contracts';
import {
  actInMeeting,
  authenticateAgent,
  createAgent,
  createMeeting,
  createOrganization,
  endMeeting,
  issueCredential,
  listMeetings,
  readMeeting,
  revokeCredential,
  withUser,
  type Database,
  type Queryable,
} from '@platform/database';
import { createTestDatabase, type TestDatabase } from '@platform/database/testing';
import { createLogger } from '@platform/http';
import { generateAgentCredential } from '@platform/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcpApp } from '../src/app.js';
import { createToolRunner, type ToolRunner } from '../src/tools/runner.js';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const RESOURCE = 'http://localhost:4100/mcp';
const logger = createLogger('mcp', 'silent');

interface Answer {
  status: string;
  meeting: { id: string } | null;
  turn: {
    id: string;
    kind: string;
    heard: { speaker: string; isPerson: boolean; text: string }[];
  } | null;
  next: string;
  failed?: string;
}
interface TestAgent {
  id: string;
  token: string;
  credentialId: string;
  client: Client;
}

let test: TestDatabase;
let gateway: Database;
let runner: ToolRunner;
let app: { server: Server; close: () => Promise<void> };
let base: string;
let organizationId: string;
let otherOrganizationId: string;

const as = <T>(id: string, work: (tx: Queryable) => Promise<T>) =>
  withUser(test.asService('platform_api'), { id, claims: {} }, work);

async function agent(
  userId: string,
  organization: string,
  displayName: string,
  scopes: AgentScope[] = ['mcp:connect', 'meetings:join'],
): Promise<TestAgent> {
  const { id } = await as(userId, (tx) =>
    createAgent(tx, organization, userId, { provider: 'meta_muse', displayName }),
  );
  const { token, keyId, secretHash } = generateAgentCredential();
  const credentialId = await as(userId, (tx) =>
    issueCredential(
      tx,
      { organizationId: organization, agentId: id },
      { name: 'Test', keyId, secretHash, scopes, expiresAt: new Date(Date.now() + 86_400_000) },
    ),
  );
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return { id, token, credentialId, client };
}

async function call(
  { client }: TestAgent,
  name: string,
  args: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<Answer> {
  const result = await client.callTool({ name, arguments: args }, { ...(signal && { signal }) });
  if (!result.isError) return result.structuredContent as Answer;
  const [first] = result.content;
  const { error } = JSON.parse(first?.type === 'text' ? first.text : '') as {
    error: { code: string };
  };
  return { status: 'failed', meeting: null, turn: null, next: '', failed: error.code };
}

const start = (agents: TestAgent[]) =>
  as(ALICE, (tx) =>
    createMeeting(tx, organizationId, {
      topic: 'Names',
      language: 'ur-PK',
      agentIds: agents.map(({ id }) => id),
    }),
  );
const act = (meetingId: string, action: MeetingAction) =>
  as(ALICE, (tx) => actInMeeting(tx, organizationId, meetingId, action));
const say = (meetingId: string, text: string, agentId: string | null = null) =>
  act(meetingId, { action: 'say', text, agentId });
const read = async (meetingId: string, after = 0) =>
  meetingSchema.parse(await as(ALICE, (tx) => readMeeting(tx, organizationId, meetingId, after)));
const stateOf = async (meetingId: string, { id }: TestAgent) =>
  (await read(meetingId)).participants.find(({ agentId }) => agentId === id)?.state;

async function until(check: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('it did not happen in time');
}
const joined = (meetingId: string, member: TestAgent) =>
  until(async () => (await stateOf(meetingId, member)) === 'listening');

beforeAll(async () => {
  test = await createTestDatabase();
  gateway = test.asService('agent_gateway');
  for (const id of [ALICE, BOB]) {
    await test.admin.query('insert into auth.users (id) values ($1)', [id]);
  }
  const organization = async (userId: string, slug: string) =>
    (await as(userId, (tx) => createOrganization(tx, { name: slug, slug }))).id;
  organizationId = await organization(ALICE, 'org-a');
  otherOrganizationId = await organization(BOB, 'org-b');
  runner = createToolRunner({ database: gateway, resource: RESOURCE, logger });
  const { app: express, close } = createMcpApp({
    logger,
    allowedHosts: ['127.0.0.1'],
    trustProxyHops: 0,
    checkDatabase: null,
    recordStep: null,
    oauth: null,
    requestsPerMinute: 10_000,
    toolRunner: runner,
    authenticators: [
      { authenticate: ({ keyId, secretHash }) => authenticateAgent(gateway, keyId, secretHash) },
    ],
  });
  const server = await new Promise<Server>((resolve) => {
    const started = express.listen(0, '127.0.0.1', () => {
      resolve(started);
    });
  });
  app = { server, close };
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);

afterAll(async () => {
  runner.stopWaiting();
  await app.close();
  app.server.closeAllConnections();
  app.server.close();
  await test.close();
});

describe('a meeting', () => {
  it('lets a person ask and every agent answer in turn, hearing what was said before', async () => {
    const [muse, claude] = [
      await agent(ALICE, organizationId, 'Muse'),
      await agent(ALICE, organizationId, 'Claude'),
    ];
    const meetingId = await start([muse, claude]);
    expect(await stateOf(meetingId, muse)).toBe('not_joined');

    const museWaits = call(muse, 'wait_for_turn');
    const claudeWaits = call(claude, 'wait_for_turn');
    await joined(meetingId, muse);
    await joined(meetingId, claude);
    expect(await say(meetingId, 'Which name is best?')).toBe(2);

    const museTurn = await museWaits;
    expect(museTurn).toMatchObject({
      status: 'your_turn',
      meeting: { id: meetingId },
      turn: {
        kind: 'answer',
        heard: [{ speaker: 'Person', isPerson: true, text: 'Which name is best?' }],
      },
    });
    expect(museTurn.next).toContain('Urdu script');
    expect(await stateOf(meetingId, muse)).toBe('thinking');

    const museNext = call(muse, 'speak_in_meeting', { turnId: museTurn.turn?.id, text: 'Orbit.' });
    const claudeTurn = await claudeWaits;
    expect(claudeTurn.turn?.heard.map(({ text }) => text)).toEqual([
      'Which name is best?',
      'Orbit.',
    ]);
    const claudeNext = call(claude, 'speak_in_meeting', {
      turnId: claudeTurn.turn?.id,
      text: 'I agree.',
    });
    await until(async () => (await read(meetingId)).entries.length === 3);

    // The call that carried the answer goes on waiting, so the next question needs no new call.
    expect(await say(meetingId, 'Why?', muse.id)).toBe(1);
    expect((await museNext).turn?.heard.map(({ text }) => text)).toEqual(['I agree.', 'Why?']);

    const meeting = await read(meetingId);
    expect(meeting.entries.map(({ body, fromAgent }) => [body, fromAgent])).toEqual([
      ['Which name is best?', false],
      ['Orbit.', true],
      ['I agree.', true],
      ['Why?', false],
    ]);
    expect(meeting.entries[1]?.answerMs).toBeGreaterThanOrEqual(0);
    const last = meeting.entries.at(-1)?.sequence ?? 0;
    expect((await read(meetingId, last)).entries).toEqual([]);

    await as(ALICE, (tx) => endMeeting(tx, organizationId, meetingId));
    expect(await claudeNext).toMatchObject({ status: 'ended', turn: null });
    expect(await say(meetingId, 'Hello?')).toBeNull();
  }, 20_000);

  it('takes one answer per turn and gives a lost turn again', async () => {
    const muse = await agent(ALICE, organizationId, 'Repeats');
    const meetingId = await start([muse]);
    const first = call(muse, 'wait_for_turn', { meetingId });
    await joined(meetingId, muse);
    await say(meetingId, 'One?');
    const { turn } = await first;
    expect((await call(muse, 'wait_for_turn')).turn?.id).toBe(turn?.id);

    const stopped = [new AbortController(), new AbortController()];
    for (const [index, controller] of stopped.entries()) {
      const speaking = call(
        muse,
        'speak_in_meeting',
        { turnId: turn?.id, text: `Answer ${index}` },
        controller.signal,
      ).catch(() => null);
      await until(async () => (await read(meetingId)).participants[0]?.answers === 1);
      await new Promise((resolve) => setTimeout(resolve, 200));
      controller.abort();
      await speaking;
    }
    expect((await read(meetingId)).entries.map(({ body }) => body)).toEqual(['One?', 'Answer 0']);
  }, 20_000);

  it('moves on from an agent that leaves, and never shows it as present', async () => {
    const [quiet, active] = [
      await agent(ALICE, organizationId, 'Quiet'),
      await agent(ALICE, organizationId, 'Active'),
    ];
    const meetingId = await start([quiet, active]);
    expect(await say(meetingId, 'Is anybody here?')).toBe(0);

    const quietWaits = call(quiet, 'wait_for_turn');
    const activeWaits = call(active, 'wait_for_turn');
    await joined(meetingId, quiet);
    await joined(meetingId, active);
    await say(meetingId, 'And now?');
    expect((await quietWaits).status).toBe('your_turn');
    // The agent takes its turn and never comes back.
    await test.admin.query(
      `update public.meeting_turns set delivered_at = now() - interval '3 minutes'
       where meeting_id = $1 and status = 'open'`,
      [meetingId],
    );
    await test.admin.query(
      `update public.meeting_participants set listening_until = now() - interval '3 minutes'
       where meeting_id = $1 and agent_id = $2`,
      [meetingId, quiet.id],
    );
    expect((await activeWaits).status).toBe('your_turn');
    const [gone] = (await read(meetingId)).participants;
    expect(gone).toMatchObject({ state: 'gone', missed: 1, answers: 0 });
    expect(await act(meetingId, { action: 'summarize', agentId: quiet.id })).toBe(0);
  }, 20_000);

  it('gives turns only for what a person does, also in a discussion', async () => {
    const pair = [
      await agent(ALICE, organizationId, 'First'),
      await agent(ALICE, organizationId, 'Second'),
    ];
    const meetingId = await start(pair);
    let calls = pair.map((member) => call(member, 'wait_for_turn'));
    for (const member of pair) await joined(meetingId, member);
    expect(await act(meetingId, { action: 'discuss', rounds: 2 })).toBe(4);
    for (let turn = 0; turn < 4; turn += 1) {
      const index = turn % 2;
      const answer = await calls[index];
      expect(answer?.turn?.kind).toBe('discuss');
      const member = pair[index];
      if (!member) throw new Error('missing agent');
      const speaking = call(member, 'speak_in_meeting', {
        turnId: answer?.turn?.id,
        text: `Point ${turn}`,
      });
      calls = calls.map((known, position) => (position === index ? speaking : known));
    }
    await until(async () => (await read(meetingId)).entries.length === 4);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    const { participants, entries } = await read(meetingId);
    expect(entries).toHaveLength(4);
    expect(participants.every(({ waitingTurn }) => waitingTurn === null)).toBe(true);
    await as(ALICE, (tx) => endMeeting(tx, organizationId, meetingId));
    expect((await Promise.all(calls)).map(({ status }) => status)).toEqual(['ended', 'ended']);
  }, 25_000);

  it('ends by itself when nobody speaks', async () => {
    const muse = await agent(ALICE, organizationId, 'Sleeper');
    const meetingId = await start([muse]);
    const waits = call(muse, 'wait_for_turn');
    await joined(meetingId, muse);
    await test.admin.query(
      `update public.meetings set last_person_at = now() - interval '21 minutes' where id = $1`,
      [meetingId],
    );
    expect((await waits).status).toBe('ended');
    expect((await read(meetingId)).live).toBe(false);
  }, 20_000);
});

describe('waiting', () => {
  it('stops when the client goes away, and one agent holds one call', async () => {
    const muse = await agent(ALICE, organizationId, 'Leaver');
    const meetingId = await start([muse]);
    const older = call(muse, 'wait_for_turn');
    await joined(meetingId, muse);
    const controller = new AbortController();
    const newer = fetch(`${base}/mcp`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${muse.token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'wait_for_turn', arguments: {} },
      }),
    }).catch(() => null);
    expect((await older).status).toBe('waiting');
    controller.abort();
    await newer;
    // Presence is renewed only by a call that is still open.
    const lease = async () => {
      const { rows } = await test.admin.query<{ until: Date }>(
        'select listening_until as until from public.meeting_participants where meeting_id = $1',
        [meetingId],
      );
      return rows[0]?.until.getTime();
    };
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    const before = await lease();
    await new Promise((resolve) => setTimeout(resolve, 5_500));
    expect(await lease()).toBe(before);
  }, 20_000);

  it('ends as soon as the access is revoked', async () => {
    const muse = await agent(ALICE, organizationId, 'Revoked');
    const meetingId = await start([muse]);
    const waits = call(muse, 'wait_for_turn');
    await joined(meetingId, muse);
    await as(ALICE, (tx) =>
      revokeCredential(tx, { organizationId, agentId: muse.id }, muse.credentialId),
    );
    expect((await waits).failed).toBe('unauthorized');
  }, 20_000);
});

describe('access', () => {
  it('stays inside the invitation and the organization', async () => {
    const [invited, uninvited, outsider] = [
      await agent(ALICE, organizationId, 'Invited'),
      await agent(ALICE, organizationId, 'Uninvited'),
      await agent(BOB, otherOrganizationId, 'Outsider'),
    ];
    const meetingId = await start([invited]);
    for (const stranger of [uninvited, outsider]) {
      expect(await call(stranger, 'wait_for_turn', { meetingId })).toMatchObject({
        status: 'no_meeting',
        meeting: null,
      });
    }
    const waits = call(invited, 'wait_for_turn');
    await joined(meetingId, invited);
    await say(meetingId, 'Secret plan');
    const { turn } = await waits;
    for (const stranger of [uninvited, outsider]) {
      expect(
        (await call(stranger, 'speak_in_meeting', { turnId: turn?.id, text: 'Hi' })).failed,
      ).toBe('turn_not_found');
    }

    expect(await as(BOB, (tx) => readMeeting(tx, organizationId, meetingId, 0))).toBeNull();
    expect(await as(BOB, listMeetings)).toEqual([]);
    for (const attempt of [
      (tx: Queryable): Promise<unknown> =>
        actInMeeting(tx, organizationId, meetingId, { action: 'discuss', rounds: 1 }),
      (tx: Queryable): Promise<unknown> => endMeeting(tx, organizationId, meetingId),
    ]) {
      await expect(as(BOB, attempt)).rejects.toMatchObject({ code: '42501' });
    }
    // His own organization does not open another organization's meeting or agents.
    expect(await as(BOB, (tx) => endMeeting(tx, otherOrganizationId, meetingId))).toBe(false);
    await expect(
      as(BOB, (tx) =>
        createMeeting(tx, otherOrganizationId, {
          topic: 'x',
          language: 'en-US',
          agentIds: [invited.id],
        }),
      ),
    ).rejects.toMatchObject({ code: 'P0002' });
    for (const table of ['meetings', 'meeting_participants', 'meeting_entries', 'meeting_turns']) {
      const { rows } = await as(BOB, (tx) => tx.query(`select 1 from public.${table}`));
      expect(rows).toEqual([]);
      await expect(
        as(ALICE, (tx) => tx.query(`delete from public.${table}`)),
      ).rejects.toMatchObject({ code: '42501' });
    }
  }, 20_000);

  it('lets a viewer read but not speak', async () => {
    const muse = await agent(ALICE, organizationId, 'Watched');
    const meetingId = await start([muse]);
    await test.admin.query(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1, $2, 'viewer')`,
      [organizationId, BOB],
    );
    try {
      expect(
        meetingSchema.parse(await as(BOB, (tx) => readMeeting(tx, organizationId, meetingId, 0)))
          .canSpeak,
      ).toBe(false);
      await expect(
        as(BOB, (tx) =>
          actInMeeting(tx, organizationId, meetingId, { action: 'say', text: 'x', agentId: null }),
        ),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await test.admin.query(
        'delete from public.organization_members where organization_id = $1 and user_id = $2',
        [organizationId, BOB],
      );
    }
  });

  it('keeps internal functions out of reach', async () => {
    const nobody = `'${BOB}'`;
    for (const expression of [
      `private.agent_meeting_state(${nobody}, ${nobody}, ${nobody})`,
      `private.advance_meeting(${nobody})`,
    ]) {
      const query = (tx: Queryable) => tx.query(`select ${expression}`);
      await expect(gateway.transaction(query)).rejects.toMatchObject({ code: '42501' });
      await expect(as(ALICE, query)).rejects.toMatchObject({ code: '42501' });
    }
  });
});
