import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import {
  meetingMemorySchema,
  meetingSchema,
  minutesOfMeetingSchema,
  type AgentScope,
  type MeetingAction,
} from '@platform/contracts';
import {
  actInMeeting,
  authenticateAgent,
  createAgent,
  createMeeting,
  createOrganization,
  endMeeting,
  issueCredential,
  listMeetingMemory,
  listMeetings,
  readLastMinutes,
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

/** Some tests leave a call waiting. The server has to answer it before its connection is closed. */
const underWay = new Set<Promise<unknown>>();

async function call(
  { client }: TestAgent,
  name: string,
  args: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<Answer> {
  const request = client.callTool({ name, arguments: args }, { ...(signal && { signal }) });
  underWay.add(request);
  const result = await request.finally(() => underWay.delete(request));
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
  await Promise.allSettled(underWay);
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
    const question = { action: 'say', text: 'Which name is best?', agentId: null } as const;
    expect(await act(meetingId, { ...question, rounds: 1 })).toBe(2);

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
    // Muse was still thinking, so it is asked for the minutes first and Claude is not needed.
    expect((await read(meetingId)).minutesBy).toBe('Muse');
    const late = await call(muse, 'wait_for_turn', { meetingId });
    expect(late.next).toContain('write its minutes');
    await call(muse, 'speak_in_meeting', { turnId: late.turn?.id, text: 'Decided: Orbit.' });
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
    const [first] = pair;
    const minutes = await calls[0];
    if (!first) throw new Error('missing agent');
    expect(minutes?.turn?.heard).toHaveLength(4);
    expect(
      (await call(first, 'speak_in_meeting', { turnId: minutes?.turn?.id, text: 'Minutes' }))
        .status,
    ).toBe('ended');
    expect((await calls[1])?.status).toBe('ended');
  }, 25_000);

  it('lets agents discuss what is said to everyone, and only one answer when it is called', async () => {
    const [muse, claude] = [
      await agent(ALICE, organizationId, 'Muse in a discussion'),
      await agent(ALICE, organizationId, 'Claude in a discussion'),
    ];
    const meetingId = await start([muse, claude]);
    const museWaits = call(muse, 'wait_for_turn');
    await joined(meetingId, muse);
    // One agent alone cannot discuss.
    expect(await say(meetingId, 'Anybody?')).toBe(1);
    const alone = await museWaits;
    expect(alone.turn?.kind).toBe('answer');
    let museNext = call(muse, 'speak_in_meeting', { turnId: alone.turn?.id, text: 'Me.' });
    const claudeWaits = call(claude, 'wait_for_turn');
    await joined(meetingId, claude);
    await until(async () => (await read(meetingId)).entries.length === 2);

    expect(await say(meetingId, 'Which name is best?')).toBe(6);
    const own = await museNext;
    expect(own.turn?.kind).toBe('discuss');
    // The person waits for the first answer, so looking things up is left to the next ones.
    expect(own.next).toContain('You are the first');
    expect(own.next).not.toContain('check the most important one');
    museNext = call(muse, 'speak_in_meeting', { turnId: own.turn?.id, text: 'Orbit.' });
    const other = await claudeWaits;
    expect(other.next).toContain('First work out your own view');
    expect(other.next).toContain('check the most important one');
    const claudeNext = call(claude, 'speak_in_meeting', {
      turnId: other.turn?.id,
      text: 'Sangam.',
    });
    const reply = await museNext;
    expect(reply.turn?.heard.map(({ text }) => text)).toEqual(['Sangam.']);
    expect(reply.next).toContain('React first to what was said last');

    // The person cuts in and calls Claude. Its turn from the discussion is gone, and Muse listens.
    expect(await say(meetingId, 'Claude, why?', claude.id)).toBe(1);
    museNext = call(muse, 'speak_in_meeting', {
      turnId: reply.turn?.id,
      text: 'Orbit is shorter.',
    });
    const called = await claudeNext;
    expect(called.turn).toMatchObject({ kind: 'answer' });
    const claudeLast = call(claude, 'speak_in_meeting', {
      turnId: called.turn?.id,
      text: 'It means a meeting place.',
    });
    await until(async () => (await read(meetingId)).entries.length === 8);
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    expect((await read(meetingId)).participants.map(({ waitingTurn }) => waitingTurn)).toEqual([
      null,
      null,
    ]);
    expect(await say(meetingId, 'Muse?', muse.id)).toBe(1);
    expect((await museNext).turn?.heard.map(({ text }) => text)).toEqual([
      'Claude, why?',
      'It means a meeting place.',
      'Muse?',
    ]);
    await as(ALICE, (tx) => endMeeting(tx, organizationId, meetingId));
    const minutes = await call(muse, 'wait_for_turn', { meetingId });
    await call(muse, 'speak_in_meeting', { turnId: minutes.turn?.id, text: 'Minutes' });
    expect((await claudeLast).status).toBe('ended');
  }, 25_000);

  it('stops a discussion after the agent that is thinking', async () => {
    const pair = [
      await agent(ALICE, organizationId, 'Thinks'),
      await agent(ALICE, organizationId, 'Queued'),
    ];
    const meetingId = await start(pair);
    const calls = pair.map((member) => call(member, 'wait_for_turn'));
    for (const member of pair) await joined(meetingId, member);
    expect(await act(meetingId, { action: 'say', text: 'Which?', agentId: null, rounds: 5 })).toBe(
      10,
    );
    await calls[0];
    expect(await act(meetingId, { action: 'stop' })).toBe(0);
    expect((await read(meetingId)).participants.map(({ waitingTurn }) => waitingTurn)).toEqual([
      'open',
      null,
    ]);
    await as(ALICE, (tx) => endMeeting(tx, organizationId, meetingId));
    await expect(act(meetingId, { action: 'stop' })).resolves.toBeNull();
  }, 20_000);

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

/** Joins, answers one question and waits again. */
async function answerOnce(meetingId: string, member: TestAgent, question: string, text: string) {
  const waits = call(member, 'wait_for_turn', { meetingId });
  await joined(meetingId, member);
  await say(meetingId, question, member.id);
  const answer = await waits;
  const next = call(member, 'speak_in_meeting', { turnId: answer.turn?.id, text });
  await joined(meetingId, member);
  return { answer, next };
}
const end = (meetingId: string) => as(ALICE, (tx) => endMeeting(tx, organizationId, meetingId));
const memoryOf = async (userId: string, agentId: string) =>
  meetingMemorySchema
    .array()
    .parse(await as(userId, (tx) => listMeetingMemory(tx, 'meta_muse')))
    .filter((memory) => memory.agentId === agentId);
const lastMinutes = async (userId: string) =>
  minutesOfMeetingSchema.nullable().parse(await as(userId, readLastMinutes));

describe('minutes and memory', () => {
  it('asks a present agent for the minutes and gives them back in its next meeting', async () => {
    const muse = await agent(ALICE, organizationId, 'Keeper');
    const meetingId = await start([muse]);
    const { answer, next } = await answerOnce(meetingId, muse, 'Which name?', 'Orbit.');
    expect(answer.turn?.heard.map(({ text }) => text)).toEqual(['Which name?']);
    await end(meetingId);

    const asked = await next;
    // Looks like a summary to clients that know the tools from before.
    expect(asked).toMatchObject({ status: 'your_turn', turn: { kind: 'summary' } });
    expect(asked.next).toContain('invent nothing');
    expect(asked.turn?.heard.map(({ speaker, text }) => [speaker, text])).toEqual([
      ['Person', 'Which name?'],
      ['Keeper', 'Orbit.'],
    ]);
    expect(await lastMinutes(ALICE)).toMatchObject({
      meetingId,
      minutes: null,
      minutesBy: 'Keeper',
    });
    const spoken = { turnId: asked.turn?.id, text: 'Decided: Orbit.' };
    expect((await call(muse, 'speak_in_meeting', spoken)).status).toBe('ended');
    // Written once, also when the call is repeated.
    await call(muse, 'speak_in_meeting', { ...spoken, text: 'Something else' });

    const meeting = await read(meetingId);
    expect(meeting).toMatchObject({ live: false, minutesBy: null });
    expect(meeting.participants[0]).toMatchObject({ answers: 1, missed: 0 });
    expect(meeting.entries.map(({ body, isMinutes }) => [body, isMinutes])).toEqual([
      ['Which name?', false],
      ['Orbit.', false],
      ['Decided: Orbit.', true],
    ]);
    const minutes = { body: 'Decided: Orbit.', author: 'Keeper', atEnd: true };
    expect(await lastMinutes(ALICE)).toMatchObject({ meetingId, minutes });
    expect(await memoryOf(ALICE, muse.id)).toMatchObject([
      { meetingId, minutes, statementCount: 1, statements: [{ body: 'Orbit.' }] },
    ]);

    const secondId = await start([muse]);
    const second = await answerOnce(secondId, muse, 'What did we decide?', 'Orbit, as before.');
    const [saved, question] = second.answer.turn?.heard ?? [];
    expect(saved).toMatchObject({ speaker: 'Saved from an earlier meeting', isPerson: false });
    expect(saved?.text).toContain('Minutes, written by Keeper:\nDecided: Orbit.');
    expect(saved?.text).toContain('- Orbit.');
    expect(question?.text).toBe('What did we decide?');
    // Memory comes once in each meeting.
    await say(secondId, 'Sure?');
    expect((await second.next).turn?.heard.map(({ text }) => text)).toEqual(['Sure?']);
  }, 30_000);

  it('gives memory only to an agent that was there, and to nobody outside', async () => {
    const [present, absent, outsider] = [
      await agent(ALICE, organizationId, 'Present'),
      await agent(ALICE, organizationId, 'Absent'),
      await agent(BOB, otherOrganizationId, 'Foreign'),
    ];
    const meetingId = await start([present, absent]);
    const { next } = await answerOnce(meetingId, present, 'Code word?', 'Falcon.');
    await end(meetingId);
    const asked = await next;
    await call(present, 'speak_in_meeting', { turnId: asked.turn?.id, text: 'Falcon it is.' });

    const secondId = await start([absent]);
    const second = await answerOnce(secondId, absent, 'What was it?', 'I was not there.');
    expect(JSON.stringify(second.answer)).not.toContain('Falcon');
    expect(await memoryOf(ALICE, absent.id)).toMatchObject([{ meetingId: secondId }]);
    expect(await memoryOf(BOB, present.id)).toEqual([]);
    expect(await lastMinutes(BOB)).toBeNull();
    expect(
      (await call(outsider, 'speak_in_meeting', { turnId: asked.turn?.id, text: 'Hi' })).failed,
    ).toBe('turn_not_found');
  }, 30_000);

  it('asks the next agent when the first has left, and shows none when all have', async () => {
    const [leaver, stayer] = [
      await agent(ALICE, organizationId, 'Leaves'),
      await agent(ALICE, organizationId, 'Stays'),
    ];
    const meetingId = await start([leaver, stayer]);
    const stays = call(stayer, 'wait_for_turn', { meetingId });
    await joined(meetingId, stayer);
    const { next } = await answerOnce(meetingId, leaver, 'Hello?', 'Hello.');
    await end(meetingId);
    expect((await next).turn?.kind).toBe('summary');
    const passes = () =>
      test.admin.query(
        `update public.meeting_turns set delivered_at = now() - interval '3 minutes'
         where meeting_id = $1 and status = 'open' and is_minutes`,
        [meetingId],
      );
    await passes();
    const second = await stays;
    expect(second.next).toContain('write its minutes');
    expect((await read(meetingId)).minutesBy).toBe('Stays');
    await passes();
    expect(await read(meetingId)).toMatchObject({ minutesBy: null });
    expect(await lastMinutes(ALICE)).toMatchObject({ meetingId, minutes: null, minutesBy: null });
  }, 30_000);

  it('keeps an answer that was under way when the meeting ended', async () => {
    const muse = await agent(ALICE, organizationId, 'Thinker');
    const meetingId = await start([muse]);
    const waits = call(muse, 'wait_for_turn', { meetingId });
    await joined(meetingId, muse);
    await say(meetingId, 'And?');
    const { turn } = await waits;
    await end(meetingId);
    const asked = await call(muse, 'speak_in_meeting', { turnId: turn?.id, text: 'Late.' });
    // Nothing had been said by an agent, so there is nothing to write minutes about.
    expect(asked.failed).toBe('meeting_ended');

    const secondId = await start([muse]);
    const { next } = await answerOnce(secondId, muse, 'One?', 'First.');
    await say(secondId, 'Two?');
    const thinking = await next;
    await end(secondId);
    const last = await call(muse, 'speak_in_meeting', {
      turnId: thinking.turn?.id,
      text: 'Second.',
    });
    expect(last.next).toContain('write its minutes');
    expect(last.turn?.heard.map(({ text }) => text)).toEqual(['One?', 'First.', 'Two?', 'Second.']);
  }, 30_000);

  it('also asks when a meeting ends by itself, but not long afterwards', async () => {
    const muse = await agent(ALICE, organizationId, 'Patient');
    const meetingId = await start([muse]);
    const { next } = await answerOnce(meetingId, muse, 'Hello?', 'Hello.');
    await test.admin.query(
      `update public.meetings set last_person_at = now() - interval '21 minutes' where id = $1`,
      [meetingId],
    );
    const asked = await next;
    expect(asked.next).toContain('write its minutes');
    await test.admin.query(
      `update public.meeting_turns set created_at = now() - interval '11 minutes'
       where meeting_id = $1`,
      [meetingId],
    );
    expect(
      (await call(muse, 'speak_in_meeting', { turnId: asked.turn?.id, text: 'Too late' })).failed,
    ).toBe('meeting_ended');
    expect((await call(muse, 'wait_for_turn', { meetingId })).status).toBe('ended');
    expect((await read(meetingId)).minutesBy).toBeNull();
  }, 30_000);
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
      `private.close_meeting(${nobody})`,
      `private.meeting_minutes(${nobody})`,
      `private.minutes_writer(${nobody})`,
      `private.agent_memory(${nobody}, ${nobody}, ${nobody})`,
    ]) {
      const query = (tx: Queryable) => tx.query(`select ${expression}`);
      await expect(gateway.transaction(query)).rejects.toMatchObject({ code: '42501' });
      await expect(as(ALICE, query)).rejects.toMatchObject({ code: '42501' });
    }
  });
});
