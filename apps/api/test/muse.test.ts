import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AGENT_SCOPES, type AgentExchange, type ConnectionStep } from '@platform/contracts';
import { authenticateAgent, recordConnectionStep } from '@platform/database';
import { createTestDatabase, type TestDatabase } from '@platform/database/testing';
import { createLogger } from '@platform/http';
import { museOAuthDetailsSchema } from '@platform/muse';
import { createClientResolver } from '@platform/oauth';
import { parseAgentCredential } from '@platform/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/app.js';

/** Alice owns the organization, Vera may only look, Bob belongs to another one. */
const USERS = {
  alice: '00000000-0000-4000-8000-00000000000a',
  bob: '00000000-0000-4000-8000-00000000000b',
  vera: '00000000-0000-4000-8000-00000000000c',
} as const;
type Person = keyof typeof USERS;

let testDatabase: TestDatabase;
let server: Server;
let organizationId: string;
let agentId: string;
let agentPath: string;
let credentialPath: string;

interface ResponseBody extends AgentExchange {
  organization: { id: string };
  agent: { id: string; displayName: string };
  token: string;
  steps: ConnectionStep[];
  links: { agentId: string; state: string; scopes: string[] }[];
}

async function call(person: Person | null, method: string, path: string, body?: unknown) {
  const response = await fetch(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1${path}`,
    {
      method,
      headers: {
        ...(person && { authorization: `Bearer ${person}` }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    },
  );
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as ResponseBody };
}

const authenticate = async (token: string) => {
  const presented = parseAgentCredential(token);
  if (!presented) throw new Error('the token is malformed');
  const gateway = testDatabase.asService('agent_gateway');
  return authenticateAgent(gateway, presented.keyId, presented.secretHash);
};

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  for (const id of Object.values(USERS)) {
    await testDatabase.admin.query('insert into auth.users (id) values ($1)', [id]);
  }
  const app = createApiApp({
    logger: createLogger('api', 'silent'),
    trustProxyHops: 0,
    webOrigin: 'https://app.example.com',
    authorizationServer: {
      issuer: 'https://mcp.example.com',
      resource: 'https://mcp.example.com/mcp',
      scopes: [...AGENT_SCOPES],
      resolveClient: createClientResolver(),
    },
    database: testDatabase.asService('platform_api'),
    // The verifier itself is tested in api.test.ts. Here the token is the person's name.
    verifyUserToken: (token) =>
      token in USERS
        ? Promise.resolve({ id: USERS[token as Person], claims: {} })
        : Promise.reject(new Error('unknown person')),
  });
  server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => {
      resolve(started);
    });
  });
  const created = await call('alice', 'POST', '/organizations', { name: 'A', slug: 'org-a' });
  organizationId = created.body.organization.id;
  await testDatabase.admin.query(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'viewer')`,
    [organizationId, USERS.vera],
  );
  const agent = await call('alice', 'POST', `/organizations/${organizationId}/agents`, {
    provider: 'meta_muse',
    displayName: 'My Muse',
  });
  agentId = agent.body.agent.id;
  agentPath = `/organizations/${organizationId}/agents/${agentId}`;
  credentialPath = `/organizations/${organizationId}/integrations/muse/${agentId}/credential`;
}, 60_000);

afterAll(async () => {
  server.close();
  await testDatabase.close();
});

describe('who may do what', () => {
  const routes = (): [string, string, unknown?][] => [
    ['PATCH', agentPath, { displayName: 'X' }],
    ['POST', `${agentPath}/disconnect`],
    ['POST', credentialPath, { choices: [], expiresInDays: 1 }],
    ['POST', `${agentPath}/messages`, { body: 'x' }],
    ['POST', `${agentPath}/tasks`, { title: 'x', description: null }],
  ];

  it('nobody without a session', async () => {
    for (const [method, path, body] of [
      ...routes(),
      ['GET', '/integrations/muse'],
      ['GET', `${agentPath}/exchange`],
      ['GET', `${agentPath}/connection-steps`],
    ] as [string, string, unknown?][]) {
      expect((await call(null, method, path, body)).status).toBe(401);
    }
  });

  it.each(['vera', 'bob'] as const)('%s changes nothing', async (person) => {
    for (const [method, path, body] of routes()) {
      expect([403, 404]).toContain((await call(person, method, path, body)).status);
    }
    const { rows } = await testDatabase.admin.query(
      `select 1 from public.messages union all select 1 from public.tasks
       union all select 1 from public.agent_credentials`,
    );
    expect(rows).toEqual([]);
  });

  it('members of another organization see nothing, viewers see but cannot write', async () => {
    expect((await call('bob', 'GET', `${agentPath}/exchange`)).status).toBe(404);
    expect((await call('bob', 'GET', `${agentPath}/connection-steps`)).body.steps).toEqual([]);
    const seen = await call('vera', 'GET', `${agentPath}/exchange`);
    expect(seen.body).toEqual({ messages: [], tasks: [], canWrite: false });
  });
});

describe('a Muse agent', () => {
  it('can be renamed', async () => {
    const renamed = await call('alice', 'PATCH', agentPath, { displayName: ' Muse at home ' });
    expect(renamed.body.agent.displayName).toBe('Muse at home');
    expect((await call('alice', 'PATCH', agentPath, { displayName: '' })).status).toBe(400);
    expect((await call('alice', 'PATCH', agentPath, { provider: 'meta_muse' })).status).toBe(400);
  });

  it('gets one live token at a time, with only what was chosen', async () => {
    const first = await call('alice', 'POST', credentialPath, {
      choices: ['tasks:read'],
      expiresInDays: 30,
    });
    expect(first.status).toBe(201);
    expect(await authenticate(first.body.token)).toMatchObject({
      agentId,
      scopes: ['mcp:connect', 'mcp:ping', 'tasks:read'],
    });

    const second = await call('alice', 'POST', credentialPath, { choices: null, expiresInDays: 1 });
    expect(await authenticate(first.body.token)).toBeNull();
    expect(await authenticate(second.body.token)).toMatchObject({
      scopes: ['mcp:connect', 'mcp:ping', 'tasks:read'],
    });

    expect((await call('alice', 'POST', `${agentPath}/disconnect`)).status).toBe(204);
    expect(await authenticate(second.body.token)).toBeNull();
    const kept = await call('alice', 'POST', credentialPath, { choices: null, expiresInDays: 1 });
    expect(kept.status).toBe(409);
  });

  it.each([
    { choices: ['tasks:assign'], expiresInDays: 1 },
    { choices: ['admin'], expiresInDays: 1 },
    { choices: [], expiresInDays: 91 },
    { choices: [], expiresInDays: 0 },
    { expiresInDays: 1 },
    { choices: [], expiresInDays: 1, scopes: ['tasks:assign'] },
  ])('is refused a token for %o', async (body) => {
    expect((await call('alice', 'POST', credentialPath, body)).status).toBe(400);
  });

  it('is the only kind of agent this works for', async () => {
    const other = await call('alice', 'POST', `/organizations/${organizationId}/agents`, {
      provider: 'openai_chatgpt_dots',
      displayName: 'Dots',
    });
    const path = credentialPath.replace(agentId, other.body.agent.id);
    expect((await call('alice', 'POST', path, { choices: [], expiresInDays: 1 })).status).toBe(404);
  });

  it('can be given sign-in details that hold no secret', async () => {
    const { body } = await call('alice', 'GET', '/integrations/muse');
    const details = museOAuthDetailsSchema.parse(body);
    expect(details.authorizationUrl).toBe('https://app.example.com/connect');
    expect(details.tokenUrl).toBe('https://mcp.example.com/oauth/token');
    // The same id every time, so it does not matter when a person copied it.
    expect((await call('alice', 'GET', '/integrations/muse')).body).toEqual(body);
    const client = await createClientResolver()(details.clientId);
    expect(client).toMatchObject({ name: 'Muse' });
  });
});

describe('the exchange with an agent', () => {
  it('stores messages and tasks as text and shows them to members', async () => {
    const markup = '<script>alert(1)</script>\nSecond line';
    expect((await call('alice', 'POST', `${agentPath}/messages`, { body: markup })).status).toBe(
      201,
    );
    expect(
      (await call('alice', 'POST', `${agentPath}/tasks`, { title: 'Try', description: null }))
        .status,
    ).toBe(201);
    const { body } = await call('vera', 'GET', `${agentPath}/exchange`);
    expect(body.messages).toMatchObject([{ body: markup, direction: 'to_agent' }]);
    expect(body.tasks).toMatchObject([{ title: 'Try', status: 'open', result: null }]);
    for (const text of ['', ' ', 'a\u0000b', 'x'.repeat(8_001)]) {
      expect((await call('alice', 'POST', `${agentPath}/messages`, { body: text })).status).toBe(
        400,
      );
    }
  });

  it('shows connection steps to admins only', async () => {
    const issued = await call('alice', 'POST', credentialPath, { choices: [], expiresInDays: 1 });
    const presented = parseAgentCredential(issued.body.token);
    if (!presented) throw new Error('the token is malformed');
    const step = {
      step: 'initialized',
      clientName: 'mock-mcp-client',
      clientVersion: null,
      protocolVersion: null,
    } as const;
    const gateway = testDatabase.asService('agent_gateway');
    await recordConnectionStep(gateway, presented, 'x', step);
    // Someone who only knows the key id cannot write to the log.
    await recordConnectionStep(gateway, { ...presented, secretHash: 'f'.repeat(64) }, 'x', step);
    const { body } = await call('alice', 'GET', `${agentPath}/connection-steps`);
    expect(body.steps).toMatchObject([{ step: 'initialized', occurrences: 1 }]);
    expect((await call('vera', 'GET', `${agentPath}/connection-steps`)).body.steps).toEqual([]);
  });
});
