/**
 * The Muse integration from credential to result, with a simulated client. No real Muse takes
 * part: a passing run says nothing about whether Meta's product can connect.
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { SIMULATED_CLIENT_NAME, type AgentScope } from '@platform/contracts';
import {
  authenticateAgent,
  createAgent,
  createOrganization,
  createTask,
  disconnectAgent,
  listAgentLinks,
  listConnectionSteps,
  loadExchange,
  postMessage,
  recordConnectionStep,
  replaceCredential,
  withUser,
  type Database,
  type Queryable,
} from '@platform/database';
import { createTestDatabase, type TestDatabase } from '@platform/database/testing';
import { createLogger } from '@platform/http';
import { generateAgentCredential } from '@platform/security';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createMcpApp } from '../src/app.js';
import { reachedStep, type StepRecorder } from '../src/connection-steps.js';
import { createToolRunner } from '../src/tools/runner.js';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const RESOURCE = 'http://localhost:4100/mcp';
const logger = createLogger('mcp', 'silent');
const ALL: AgentScope[] = [
  'mcp:connect',
  'mcp:ping',
  'agent:profile:read',
  'status:write',
  'messages:read',
  'messages:send',
  'tasks:read',
  'tasks:update',
  'results:submit',
];

interface TestAgent {
  organizationId: string;
  agentId: string;
  userId: string;
}

let test: TestDatabase;
let gateway: Database;
const servers: Server[] = [];
const clients: Client[] = [];
let base: string;
let organizations = 0;

const as = <T>(id: string, work: (tx: Queryable) => Promise<T>) =>
  withUser(test.asService('platform_api'), { id, claims: {} }, work);

async function listen(recordStep: StepRecorder): Promise<string> {
  const { app } = createMcpApp({
    logger,
    allowedHosts: ['127.0.0.1'],
    trustProxyHops: 0,
    checkDatabase: null,
    recordStep,
    oauth: null,
    requestsPerMinute: 10_000,
    toolRunner: createToolRunner({
      database: gateway,
      resource: RESOURCE,
      logger,
      callsPerMinute: 10_000,
    }),
    authenticators: [
      { authenticate: ({ keyId, secretHash }) => authenticateAgent(gateway, keyId, secretHash) },
    ],
  });
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => {
      resolve(started);
    });
  });
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function newMuse(userId = ALICE, organization?: string): Promise<TestAgent> {
  organizations += 1;
  const slug = `muse-org-${organizations}`;
  const organizationId =
    organization ?? (await as(userId, (tx) => createOrganization(tx, { name: slug, slug }))).id;
  const { id: agentId } = await as(userId, (tx) =>
    createAgent(tx, organizationId, userId, {
      provider: 'meta_muse',
      displayName: `Muse ${organizations}`,
    }),
  );
  return { organizationId, agentId, userId };
}

async function issue(agent: TestAgent, scopes: AgentScope[] | null, expiresAt?: Date) {
  const { token, keyId, secretHash } = generateAgentCredential();
  const issued = await as(agent.userId, (tx) =>
    replaceCredential(tx, agent, {
      name: 'Muse connection',
      keyId,
      secretHash,
      scopes,
      expiresAt: expiresAt ?? new Date(Date.now() + 86_400_000),
    }),
  );
  return { issued, token };
}

async function connect(token: string, url = base, mode: 'auto' | 'legacy' = 'auto') {
  const client = new Client(
    { name: SIMULATED_CLIENT_NAME, version: '0.1.0' },
    { versionNegotiation: { mode } },
  );
  clients.push(client);
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

const call = (client: Client, name: string, args: Record<string, unknown> = {}) =>
  client.callTool({ name, arguments: args });
const linkOf = async (agent: TestAgent) =>
  (await as(agent.userId, listAgentLinks)).find(({ agentId }) => agentId === agent.agentId);
const stepsOf = (agent: TestAgent, userId = agent.userId) =>
  as(userId, (tx) => listConnectionSteps(tx, agent));

beforeAll(async () => {
  test = await createTestDatabase();
  gateway = test.asService('agent_gateway');
  for (const id of [ALICE, BOB]) {
    await test.admin.query('insert into auth.users (id) values ($1)', [id]);
  }
  base = await listen((proof, reached) => recordConnectionStep(gateway, proof, RESOURCE, reached));
}, 60_000);

afterAll(async () => {
  for (const client of clients) await client.close();
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  await test.close();
});

describe('a guided connection', () => {
  it.each(['auto', 'legacy'] as const)('is verified by ping, not before (%s)', async (mode) => {
    const muse = await newMuse();
    expect(await linkOf(muse)).toMatchObject({ state: 'registered', pingVerifiedAt: null });

    const { token } = await issue(muse, ['mcp:connect', 'mcp:ping']);
    expect(await linkOf(muse)).toMatchObject({ state: 'pending_verification' });
    expect(await stepsOf(muse)).toEqual([]);

    const client = await connect(token, base, mode);
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(expect.arrayContaining(['ping']));
    expect(tools.map(({ name }) => name)).not.toContain('send_message');
    expect(await linkOf(muse)).toMatchObject({
      state: 'verified',
      pingVerifiedAt: null,
      clientName: SIMULATED_CLIENT_NAME,
    });
    const steps = await stepsOf(muse);
    expect(steps.map(({ step }) => step).sort()).toEqual(['initialized', 'tools_listed']);
    expect(steps.find(({ step }) => step === 'initialized')?.protocolVersion).not.toBeNull();

    expect((await call(client, 'ping')).isError).toBeFalsy();
    const link = await linkOf(muse);
    expect(link?.state).toBe('recently_active');
    expect(link?.pingVerifiedAt).not.toBeNull();
  });

  it('needs a new ping after its access was replaced', async () => {
    const muse = await newMuse();
    const first = await issue(muse, ['mcp:connect', 'mcp:ping', 'tasks:read']);
    await call(await connect(first.token), 'ping');

    const second = await issue(muse, null);
    expect(second.issued?.scopes.slice().sort()).toEqual(['mcp:connect', 'mcp:ping', 'tasks:read']);
    await expect(connect(first.token)).rejects.toThrow();
    expect((await linkOf(muse))?.pingVerifiedAt).toBeNull();
    await call(await connect(second.token), 'ping');
    expect((await linkOf(muse))?.pingVerifiedAt).not.toBeNull();
  });

  it('ends at once when it is disconnected, also for a client that is connected', async () => {
    const muse = await newMuse();
    const { token } = await issue(muse, ['mcp:connect', 'mcp:ping']);
    const client = await connect(token);
    await call(client, 'ping');
    expect(await as(ALICE, (tx) => disconnectAgent(tx, muse.organizationId, muse.agentId))).toBe(
      true,
    );
    await expect(call(client, 'ping')).rejects.toThrow();
    expect(await linkOf(muse)).toMatchObject({ state: 'revoked', pingVerifiedAt: null });
    // Revoked permissions are not brought back without a person choosing them again.
    expect((await issue(muse, null)).issued).toBeNull();
  });

  it('refuses expired and unknown credentials and records no step for them', async () => {
    const muse = await newMuse();
    const { token } = await issue(muse, ['mcp:connect', 'mcp:ping']);
    await test.admin.query(
      `update public.agent_credentials set created_at = now() - interval '2 days',
         expires_at = now() - interval '1 day' where agent_id = $1`,
      [muse.agentId],
    );
    await expect(connect(token)).rejects.toThrow();
    await expect(connect(generateAgentCredential().token)).rejects.toThrow();
    expect(await stepsOf(muse)).toEqual([]);
    expect(await linkOf(muse)).toMatchObject({
      state: 'expired',
      lastFailure: { kind: 'credential_expired' },
    });
  });

  it('works when a step cannot be recorded', async () => {
    const muse = await newMuse();
    const { token } = await issue(muse, ['mcp:connect', 'mcp:ping']);
    const failing = vi.fn<StepRecorder>().mockRejectedValue(new Error('no database'));
    const client = await connect(token, await listen(failing));
    expect((await call(client, 'ping')).isError).toBeFalsy();
    expect(failing).toHaveBeenCalled();
  });
});

describe('connection steps', () => {
  it('count repeats instead of adding rows, and stay inside the organization', async () => {
    const muse = await newMuse();
    const { token } = await issue(muse, ['mcp:connect']);
    for (let i = 0; i < 3; i += 1) await (await connect(token)).listTools();
    const steps = await stepsOf(muse);
    expect(steps).toHaveLength(2);
    expect(steps.every(({ occurrences }) => occurrences === 3)).toBe(true);
    expect(await stepsOf(muse, BOB)).toEqual([]);
  });

  it('clean what a client says about itself', () => {
    const read = (clientInfo: unknown) =>
      reachedStep({ method: 'initialize', params: { clientInfo, protocolVersion: '2025-11-25' } });
    expect(read({ name: 'Mu\u202ese\u0000', version: 'v'.repeat(90) })).toEqual({
      step: 'initialized',
      clientName: 'Muse',
      clientVersion: 'v'.repeat(40),
      protocolVersion: '2025-11-25',
    });
    expect(read({ name: 7 })?.clientName).toBeNull();
    expect(read('x')?.clientName).toBeNull();
    for (const body of [null, [], { method: 'tools/call' }, { method: 'constructor' }]) {
      expect(reachedStep(body)).toBeNull();
    }
  });
});

describe('work between people and Muse', () => {
  it('goes from the dashboard to the agent and back, with its records', async () => {
    const muse = await newMuse();
    const client = await connect((await issue(muse, ALL)).token);
    await as(ALICE, (tx) =>
      createTask(tx, muse, ALICE, { title: 'Say hello', description: 'In one line' }),
    );
    await as(ALICE, (tx) => postMessage(tx, muse, ALICE, { body: 'Please look at your task' }));

    const inbox = await call(client, 'read_messages');
    expect(JSON.stringify(inbox.structuredContent)).toContain('Please look at your task');
    const { tasks } = (await call(client, 'get_tasks')).structuredContent as {
      tasks: { id: string; title: string }[];
    };
    expect(tasks).toMatchObject([{ title: 'Say hello' }]);
    const taskId = tasks[0]?.id;
    await call(client, 'update_task_status', { taskId, status: 'in_progress' });
    await call(client, 'submit_result', { taskId, result: '[SIMULATED] Hello' });
    await call(client, 'send_message', { body: '[SIMULATED] Done' });

    const exchange = await as(ALICE, (tx) => loadExchange(tx, muse));
    expect(exchange?.tasks).toMatchObject([
      { title: 'Say hello', status: 'completed', result: { body: '[SIMULATED] Hello' } },
    ]);
    expect(exchange?.messages).toMatchObject([
      { direction: 'from_agent', withPeople: true, body: '[SIMULATED] Done' },
      { direction: 'to_agent', withPeople: true, body: 'Please look at your task' },
    ]);
    const { rows } = await test.admin.query<{ action: string }>(
      'select distinct action from public.audit_logs where organization_id = $1',
      [muse.organizationId],
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(await as(BOB, (tx) => loadExchange(tx, muse))).toBeNull();
    expect(await as(BOB, (tx) => postMessage(tx, muse, BOB, { body: 'x' }))).toBe(false);
  });

  it('refuses tools that the owner did not allow', async () => {
    const muse = await newMuse();
    const client = await connect((await issue(muse, ['mcp:connect', 'mcp:ping'])).token);
    for (const name of ['send_message', 'submit_result', 'get_tasks']) {
      const refused = await call(client, name, { body: 'x' }).then(
        ({ isError }) => isError === true,
        () => true,
      );
      expect(refused).toBe(true);
    }
    expect((await as(ALICE, (tx) => loadExchange(tx, muse)))?.messages).toEqual([]);
  });
});

describe('loops', () => {
  it('between two agents stop after 20 messages in an hour, in both directions together', async () => {
    const one = await newMuse();
    const two = await newMuse(ALICE, one.organizationId);
    const [first, second] = [
      await connect((await issue(one, ALL)).token),
      await connect((await issue(two, ALL)).token),
    ];
    for (let i = 0; i < 10; i += 1) {
      await call(first, 'send_message', { recipientAgentId: two.agentId, body: `a${i}` });
      await call(second, 'send_message', { recipientAgentId: one.agentId, body: `b${i}` });
    }
    const stopped = await call(first, 'send_message', { recipientAgentId: two.agentId, body: 'x' });
    expect(stopped.isError).toBe(true);
    expect(JSON.stringify(stopped.content)).toContain('exchange_limit');
    // A person can still be told about it.
    expect((await call(first, 'send_message', { body: 'Stopped' })).isError).toBeFalsy();
  });

  it('of messages to people stop after 30 in an hour', async () => {
    const muse = await newMuse();
    const client = await connect((await issue(muse, ALL)).token);
    for (let i = 0; i < 30; i += 1) await call(client, 'send_message', { body: `m${i}` });
    const stopped = await call(client, 'send_message', { body: 'one more' });
    expect(JSON.stringify(stopped.content)).toContain('people_message_limit');
  });
});
