import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AGENT_SCOPES } from '@platform/contracts';
import { authenticateAgent, withToolCall } from '@platform/database';
import { createTestDatabase, type TestDatabase } from '@platform/database/testing';
import { createLogger } from '@platform/http';
import { createClientResolver, registerClient } from '@platform/oauth';
import { createUserTokenVerifier, parseAgentCredential } from '@platform/security';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiApp, type ApiDependencies } from '../src/app.js';
import { readApiEnvironment } from '../src/env.js';
import { createGoogleSynthesizer, type Synthesizer } from '../src/natural-voice.js';

const SUPABASE_URL = 'https://project.supabase.co';
const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';

const MONTHLY_CHARACTERS = 60;
const synthesize = vi.fn<Synthesizer>(() => Promise.resolve(Buffer.from('sound')));

const servers: Server[] = [];
let testDatabase: TestDatabase;
let privateKey: CryptoKey;
let base: string;
let alice: string;
let bob: string;

async function listen(overrides: Partial<ApiDependencies>): Promise<string> {
  const app = createApiApp({
    logger: createLogger('api', 'silent'),
    trustProxyHops: 0,
    authorizationServer: {
      issuer: 'https://mcp.example.com',
      resource: 'https://mcp.example.com/mcp',
      scopes: [...AGENT_SCOPES],
      resolveClient: createClientResolver(),
    },
    database: null,
    verifyUserToken: null,
    ...overrides,
  });
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => {
      resolve(started);
    });
  });
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const tokenFor = (userId: string) =>
  new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'ES256', kid: 'test' })
    .setSubject(userId)
    .setIssuer(`${SUPABASE_URL}/auth/v1`)
    .setAudience('authenticated')
    .setExpirationTime('5m')
    .sign(privateKey);

/** The parts of successful responses that these tests read. */
interface ResponseBody {
  organization: { id: string };
  agent: { id: string };
  connections: unknown[];
  credentials: unknown[];
  credential: { id: string };
  token: string;
  outcome: string;
  returnTo: string | null;
  agents: { id: string; providerConfirmed: boolean }[];
  redirectTo: string;
  grants: unknown[];
  links: { agentId: string; state: string; scopes: string[] }[];
  activity: { id: string; tool: string }[];
  nextBefore: string | null;
  events: unknown[];
  requests: { id: string; status: string }[];
}

async function call(token: string | null, method: string, path: string, body?: unknown) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as ResponseBody };
}

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  for (const id of [ALICE, BOB]) {
    await testDatabase.admin.query('insert into auth.users (id) values ($1)', [id]);
  }
  const pair = await generateKeyPair('ES256');
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test', alg: 'ES256' };
  [alice, bob] = await Promise.all([tokenFor(ALICE), tokenFor(BOB)]);
  base = await listen({
    database: testDatabase.asService('platform_api'),
    naturalVoice: { synthesize, monthlyCharacters: MONTHLY_CHARACTERS },
    verifyUserToken: createUserTokenVerifier(SUPABASE_URL, createLocalJWKSet({ keys: [jwk] })),
  });
}, 60_000);

afterAll(async () => {
  for (const server of servers) server.close();
  await testDatabase.close();
});

describe('what is kept from meetings', () => {
  it('is empty before the first meeting and takes only known providers', async () => {
    expect(await call(alice, 'GET', '/v1/meetings/last-minutes')).toMatchObject({
      status: 200,
      body: { last: null },
    });
    expect(await call(alice, 'GET', '/v1/meetings/memory?provider=meta_muse')).toMatchObject({
      status: 200,
      body: { memory: [] },
    });
    expect((await call(alice, 'GET', '/v1/meetings/memory?provider=other')).status).toBe(400);
  });
});

describe('authentication', () => {
  it.each([
    ['GET', '/v1/organizations'],
    ['POST', '/v1/organizations'],
    ['GET', '/v1/connections'],
    ['GET', `/v1/organizations/${ALICE}/agents`],
    ['POST', `/v1/organizations/${ALICE}/agents`],
    ['GET', `/v1/organizations/${ALICE}/agents/${ALICE}/credentials`],
    ['POST', `/v1/organizations/${ALICE}/agents/${ALICE}/credentials`],
    ['DELETE', `/v1/organizations/${ALICE}/agents/${ALICE}/credentials/${ALICE}`],
    ['POST', '/v1/connection-requests/check'],
    ['POST', '/v1/connection-requests/decide'],
    ['GET', '/v1/agent-links'],
    ['GET', '/v1/meetings/last-minutes'],
    ['GET', '/v1/work'],
    ['GET', '/v1/meetings/memory?provider=meta_muse'],
    ['POST', `/v1/organizations/${ALICE}/meetings/${ALICE}/speech`],
    ['GET', '/v1/approval-requests'],
    ['GET', `/v1/organizations/${ALICE}/agents/${ALICE}/activity`],
    ['GET', `/v1/organizations/${ALICE}/agents/${ALICE}/security-events`],
    ['POST', `/v1/organizations/${ALICE}/approval-requests/${ALICE}/decision`],
    ['GET', `/v1/organizations/${ALICE}/agents/${ALICE}/grants`],
    ['DELETE', `/v1/organizations/${ALICE}/agents/${ALICE}/grants/${ALICE}`],
  ])('%s %s requires a valid token', async (method, path) => {
    expect((await call(null, method, path)).status).toBe(401);
    expect((await call('not-a-token', method, path)).status).toBe(401);
  });

  it('refuses every request when authentication is not configured', async () => {
    const closed = await listen({ database: testDatabase.asService('platform_api') });
    const response = await fetch(`${closed}/v1/organizations`, {
      headers: { authorization: `Bearer ${alice}` },
    });
    expect(response.status).toBe(503);
    const ready = await fetch(`${closed}/health/ready`);
    expect(await ready.json()).toMatchObject({
      status: 'degraded',
      checks: { database: 'ok', authentication: 'not_configured' },
    });
  });
});

describe('organizations, agents and credentials', () => {
  it('runs the full credential lifecycle and keeps organizations apart', async () => {
    const created = await call(alice, 'POST', '/v1/organizations', { name: 'A', slug: 'org-a' });
    expect(created.status).toBe(201);
    const agentsPath = `/v1/organizations/${created.body.organization.id}/agents`;

    const agent = await call(alice, 'POST', agentsPath, {
      provider: 'anthropic_claude_duet',
      displayName: 'My Duet',
    });
    expect(agent.status).toBe(201);
    const credentialsPath = `${agentsPath}/${agent.body.agent.id}/credentials`;

    const connections = await call(alice, 'GET', '/v1/connections');
    expect(connections.body.connections).toEqual([
      expect.objectContaining({ status: 'disconnected', verifiedAt: null }),
    ]);

    const request = { name: 'Key', scopes: ['mcp:connect'], expiresInDays: 30 };
    const issued = await call(alice, 'POST', credentialsPath, request);
    expect(issued.status).toBe(201);
    const presented = parseAgentCredential(issued.body.token);
    if (!presented) throw new Error('issued token could not be parsed');
    const authenticate = () =>
      authenticateAgent(
        testDatabase.asService('agent_gateway'),
        presented.keyId,
        presented.secretHash,
      );
    await expect(authenticate()).resolves.toMatchObject({ agentId: agent.body.agent.id });

    const listed = await call(alice, 'GET', credentialsPath);
    expect(listed.body.credentials).toHaveLength(1);
    expect(JSON.stringify(listed.body)).not.toContain(presented.secretHash);
    expect(JSON.stringify(listed.body)).not.toContain(issued.body.token);

    // Bob is signed in but belongs to no organization that Alice can see.
    const credentialPath = `${credentialsPath}/${issued.body.credential.id}`;
    expect((await call(bob, 'GET', agentsPath)).body).toEqual({ agents: [] });
    expect((await call(bob, 'GET', credentialsPath)).body).toEqual({ credentials: [] });
    expect((await call(bob, 'GET', '/v1/connections')).body).toEqual({ connections: [] });
    expect((await call(bob, 'POST', credentialsPath, request)).status).toBe(403);
    expect((await call(bob, 'DELETE', credentialPath)).status).toBe(403);
    expect(
      (await call(bob, 'POST', agentsPath, { provider: 'meta_muse', displayName: 'X' })).status,
    ).toBe(403);
    await expect(authenticate()).resolves.not.toBeNull();

    expect((await call(alice, 'DELETE', credentialPath)).status).toBe(204);
    await expect(authenticate()).resolves.toBeNull();
  });

  it('validates input and reports conflicts', async () => {
    const post = (body: unknown) => call(bob, 'POST', '/v1/organizations', body);
    expect((await post({ name: 'B', slug: 'org-a' })).status).toBe(409);
    expect((await post({ name: 'B', slug: 'Bad Slug' })).status).toBe(400);
    expect((await post({ name: 'B', slug: 'org-b', role: 'owner' })).status).toBe(400);
    expect((await call(bob, 'GET', '/v1/organizations/not-a-uuid/agents')).status).toBe(400);
  });
});

describe('connection requests', () => {
  const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';

  function queryFor(redirectUri: string, patch: Record<string, string> = {}): string {
    const registration = registerClient({ client_name: 'Example', redirect_uris: [redirectUri] });
    if (!registration.ok) throw new Error(registration.description);
    return new URLSearchParams({
      client_id: registration.response.client_id as string,
      redirect_uri: redirectUri,
      response_type: 'code',
      code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      code_challenge_method: 'S256',
      state: 'xyz',
      ...patch,
    }).toString();
  }
  const check = (token: string, query: string) =>
    call(token, 'POST', '/v1/connection-requests/check', { query });
  const decide = (token: string, body: object) =>
    call(token, 'POST', '/v1/connection-requests/decide', body);

  let target: { organizationId: string; agentId: string; scopes: string[] };

  beforeAll(async () => {
    const created = await call(alice, 'POST', '/v1/organizations', { name: 'C', slug: 'org-c' });
    const organizationId = created.body.organization.id;
    const agent = await call(alice, 'POST', `/v1/organizations/${organizationId}/agents`, {
      provider: 'anthropic_claude_duet',
      displayName: 'Duet',
    });
    target = { organizationId, agentId: agent.body.agent.id, scopes: ['tasks:read'] };
  });

  it('tells a provider’s own address apart from any other', async () => {
    const confirmed = async (redirectUri: string) => {
      const { body } = await check(alice, queryFor(redirectUri));
      expect(body).toMatchObject({ outcome: 'ask', clientName: 'Example', clientHost: null });
      return body.agents.find((agent) => agent.id === target.agentId)?.providerConfirmed;
    };
    expect(await confirmed(CLAUDE)).toBe(true);
    expect(await confirmed('https://claude.ai.evil.example/api/mcp/auth_callback')).toBe(false);
    expect(await confirmed('http://127.0.0.1:5000/callback')).toBe(false);
  });

  it('returns a code only to the registered address, and grants nothing until it is used', async () => {
    const query = queryFor(CLAUDE);
    const { status, body } = await decide(alice, { query, decision: 'approve', ...target });
    expect(status).toBe(200);
    const url = new URL(body.redirectTo);
    expect(`${url.origin}${url.pathname}`).toBe(CLAUDE);
    expect(url.searchParams.get('code')).toMatch(/^agz_/);
    expect(url.searchParams.get('state')).toBe('xyz');
    expect(url.searchParams.get('iss')).toBe('https://mcp.example.com');
    const grants = `/v1/organizations/${target.organizationId}/agents/${target.agentId}/grants`;
    expect((await call(alice, 'GET', grants)).body.grants).toEqual([]);
    expect((await call(alice, 'DELETE', `${grants}/${ALICE}`)).status).toBe(404);
  });

  it('grants what the person chose, not what the app asked for', async () => {
    const query = queryFor(CLAUDE, { scope: 'mcp:connect messages:send offline_access' });
    expect((await check(alice, query)).body).toMatchObject({
      scopes: ['mcp:connect', 'messages:send'],
      offeredScopes: [...AGENT_SCOPES],
    });
    expect((await decide(alice, { query, decision: 'approve', ...target })).status).toBe(200);
    const { rows } = await testDatabase.admin.query<{ scopes: string[] }>(
      'select scopes from public.agent_grants where agent_id = $1 order by created_at desc limit 1',
      [target.agentId],
    );
    expect(rows[0]?.scopes).toEqual(['mcp:connect', 'tasks:read']);
    for (const scopes of [[], ['admin'], undefined]) {
      const body = { query, decision: 'approve', ...target, scopes };
      expect((await decide(alice, body)).status).toBe(400);
    }
  });

  it('returns a refusal without a code', async () => {
    const { body } = await decide(alice, { query: queryFor(CLAUDE), decision: 'deny' });
    const { searchParams } = new URL(body.redirectTo);
    expect(searchParams.get('error')).toBe('access_denied');
    expect(searchParams.has('code')).toBe(false);
  });

  it('does not let another person approve for the agent', async () => {
    const query = queryFor(CLAUDE);
    expect((await check(bob, query)).body.agents.map((agent) => agent.id)).not.toContain(
      target.agentId,
    );
    expect((await decide(bob, { query, decision: 'approve', ...target })).status).toBe(403);
  });

  it('validates the request again when it is decided', async () => {
    const query = queryFor(CLAUDE, { redirect_uri: 'https://evil.example/' });
    expect((await check(alice, query)).body).toMatchObject({ outcome: 'error', returnTo: null });
    expect((await decide(alice, { query, decision: 'approve', ...target })).status).toBe(400);
    expect((await decide(alice, { query, decision: 'deny' })).status).toBe(400);
    expect((await decide(alice, { query: queryFor(CLAUDE), decision: 'approve' })).status).toBe(
      400,
    );
  });
});

describe('agent links', () => {
  let organizationId: string;
  let agentId: string;
  let path: string;
  const stateFor = async (token: string) =>
    (await call(token, 'GET', '/v1/agent-links')).body.links.find(
      (link) => link.agentId === agentId,
    );

  beforeAll(async () => {
    const created = await call(alice, 'POST', '/v1/organizations', { name: 'L', slug: 'org-l' });
    organizationId = created.body.organization.id;
    const agent = await call(alice, 'POST', `/v1/organizations/${organizationId}/agents`, {
      provider: 'meta_muse',
      displayName: 'Linked',
    });
    agentId = agent.body.agent.id;
    path = `/v1/organizations/${organizationId}/agents/${agentId}`;
  });

  it('follow an agent from registration to activity, for its own organization only', async () => {
    expect(await stateFor(alice)).toMatchObject({ state: 'registered', scopes: [] });
    expect(await stateFor(bob)).toBeUndefined();

    const issued = await call(alice, 'POST', `${path}/credentials`, {
      name: 'Key',
      scopes: ['mcp:connect', 'mcp:ping'],
      expiresInDays: 1,
    });
    expect(await stateFor(alice)).toMatchObject({
      state: 'pending_verification',
      scopes: ['mcp:connect', 'mcp:ping'],
    });

    const presented = parseAgentCredential(issued.body.token);
    if (!presented) throw new Error('the token is malformed');
    const gateway = testDatabase.asService('agent_gateway');
    await authenticateAgent(gateway, presented.keyId, presented.secretHash);
    expect(await stateFor(alice)).toMatchObject({ state: 'verified' });

    for (let i = 0; i < 3; i += 1) {
      await withToolCall(
        gateway,
        {
          proof: presented,
          resource: 'x',
          tool: 'ping',
          input: {},
          idempotencyKey: undefined,
          maxPerMinute: 60,
          describeFailure: () => 'internal_error',
        },
        () => Promise.resolve(),
      );
    }
    expect(await stateFor(alice)).toMatchObject({ state: 'recently_active' });
    const { body } = await call(alice, 'GET', `${path}/activity`);
    expect(body.activity).toHaveLength(3);
    expect(body.nextBefore).toBeNull();
    const rest = await call(alice, 'GET', `${path}/activity?before=${body.activity[0]?.id ?? ''}`);
    expect(rest.body.activity).toHaveLength(2);
    expect((await call(alice, 'GET', `${path}/activity?before=x`)).status).toBe(400);
    expect((await call(bob, 'GET', `${path}/activity`)).body.activity).toEqual([]);

    expect(await authenticateAgent(gateway, presented.keyId, 'f'.repeat(64))).toBeNull();
    expect(await stateFor(alice)).toMatchObject({ state: 'authentication_failed' });
    expect((await call(alice, 'GET', `${path}/security-events`)).body.events).toMatchObject([
      { kind: 'bad_secret', occurrences: 1 },
    ]);
    expect((await call(bob, 'GET', `${path}/security-events`)).body.events).toEqual([]);

    await call(alice, 'DELETE', `${path}/credentials/${issued.body.credential.id}`);
    expect(await stateFor(alice)).toMatchObject({ state: 'revoked', scopes: [] });
  });

  it('let only an owner decide an approval request, once', async () => {
    const { rows } = await testDatabase.admin.query<{ id: string }>(
      `insert into public.approval_requests (organization_id, agent_id, title)
       values ($1, $2, 'Send it') returning id`,
      [organizationId, agentId],
    );
    const id = rows[0]?.id ?? '';
    const decide = async (token: string, organization = organizationId) =>
      (
        await call(
          token,
          'POST',
          `/v1/organizations/${organization}/approval-requests/${id}/decision`,
          {
            decision: 'approve',
          },
        )
      ).status;
    const ids = async (token: string) =>
      (await call(token, 'GET', '/v1/approval-requests')).body.requests.map(
        (request) => request.id,
      );
    expect(await ids(alice)).toContain(id);
    expect(await ids(bob)).not.toContain(id);
    expect(await decide(bob)).toBe(403);
    const other = await call(bob, 'POST', '/v1/organizations', { name: 'M', slug: 'org-m' });
    expect(await decide(bob, other.body.organization.id)).toBe(404);
    expect(await decide(alice)).toBe(204);
    expect(await decide(alice)).toBe(409);
  });
});

describe('natural voices', () => {
  let meeting: string;
  let agentId: string;
  let say: (body: string, age?: string) => Promise<string>;
  const speak = (token: string, entryId: string, part = 0, voice = 'Kore') =>
    fetch(`${base}${meeting}/speech`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ entryId, part, voice }),
    });

  beforeAll(async () => {
    const { body } = await call(alice, 'POST', '/v1/organizations', { name: 'V', slug: 'voices' });
    const organization = `/v1/organizations/${body.organization.id}`;
    const added = await call(alice, 'POST', `${organization}/agents`, {
      provider: 'meta_muse',
      displayName: 'Speaks',
    });
    agentId = added.body.agent.id;
    const created = await call(alice, 'POST', `${organization}/meetings`, {
      topic: 'Voices',
      language: 'ur-PK',
      agentIds: [agentId],
    });
    const { id } = created.body as unknown as { id: string };
    meeting = `${organization}/meetings/${id}`;
    say = async (text, age = '0 minutes') => {
      const { rows } = await testDatabase.admin.query<{ id: string }>(
        `insert into public.meeting_entries
           (organization_id, meeting_id, from_agent, agent_id, body, created_at)
         values ($1, $2, true, $3, $4, now() - $5::interval) returning id`,
        [body.organization.id, id, agentId, text, age],
      );
      return rows[0]?.id ?? '';
    };
  });

  it('read one sentence of an answer, and the page knows that they exist', async () => {
    const entry = await say('Pehla. Doosra?');
    const response = await speak(alice, entry, 1, 'Puck');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('audio/mpeg');
    expect(await response.text()).toBe('sound');
    expect(synthesize).toHaveBeenLastCalledWith({
      text: 'Doosra?',
      language: 'ur-PK',
      voice: 'Puck',
    });
    expect((await call(alice, 'GET', meeting)).body).toMatchObject({ naturalVoices: true });
  });

  it('are not for outsiders, viewers, old answers or words that nobody said', async () => {
    synthesize.mockClear();
    const entry = await say('Mine.');
    expect((await speak(bob, entry)).status).toBe(404);
    await testDatabase.admin.query(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1, $2, 'viewer')`,
      [meeting.split('/')[3], BOB],
    );
    expect((await speak(bob, entry)).status).toBe(404);
    expect((await speak(alice, entry, 1)).status).toBe(404);
    expect((await speak(alice, ALICE)).status).toBe(404);
    expect((await speak(alice, await say('Old.', '16 minutes'))).status).toBe(404);
    expect((await speak(alice, entry, 0, 'Nobody')).status).toBe(400);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('stop before the monthly limit and before endless repeats, and hide why a call failed', async () => {
    synthesize.mockClear();
    const entry = await say('Again.');
    synthesize.mockRejectedValueOnce(new Error('details of the service'));
    const failed = await speak(alice, entry);
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain('details');
    const repeated = [];
    for (let i = 0; i < 3; i += 1) repeated.push((await speak(alice, entry)).status);
    expect(repeated).toEqual([200, 200, 429]);
    // 25 of 60 characters are used: 7 before, and three times 6 here.
    expect((await speak(alice, await say('x'.repeat(36)))).status).toBe(429);
    const last = await say('x'.repeat(35));
    const both = await Promise.all([speak(alice, last), speak(alice, last)]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 429]);
    const used = await testDatabase.admin.query(
      'select characters::integer from private.voice_usage',
    );
    expect(used.rows).toEqual([{ characters: MONTHLY_CHARACTERS }]);
  });

  it('ask Google with the key in a header only, and name its reason without the key', async () => {
    const request = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ audioContent: Buffer.from('mp3').toString('base64') })),
    );
    const read = createGoogleSynthesizer('secret-key', request);
    const words = { text: 'سلام', language: 'ur-PK', voice: 'Kore' } as const;
    expect((await read(words)).toString()).toBe('mp3');
    const [address, init] = request.mock.calls[0] ?? [];
    expect(address).toBe('https://texttospeech.googleapis.com/v1/text:synthesize');
    expect(init?.headers).toMatchObject({ 'x-goog-api-key': 'secret-key' });
    expect(JSON.parse(init?.body as string)).toMatchObject({
      input: { text: 'سلام' },
      voice: { languageCode: 'ur-IN', name: 'ur-IN-Chirp3-HD-Kore' },
    });
    request.mockResolvedValueOnce(
      Response.json(
        { error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } },
        { status: 400 },
      ),
    );
    await expect(read(words)).rejects.toThrow(
      "Google's voice service answered 400 API_KEY_INVALID",
    );
  });
});

it('limits request rate', async () => {
  const limited = await listen({ requestsPerMinute: 2 });
  const statuses = [];
  for (let i = 0; i < 3; i += 1) {
    statuses.push((await fetch(`${limited}/v1/organizations`)).status);
  }
  expect(statuses).toEqual([503, 503, 429]);
});

describe('environment', () => {
  it('starts without Supabase only in development', () => {
    expect(readApiEnvironment({ APP_ENV: 'development' }).API_DATABASE_URL).toBeUndefined();
    expect(readApiEnvironment({ APP_ENV: 'development' }).VOICE_MONTHLY_CHARACTERS).toBe(900_000);
    expect(() => readApiEnvironment({})).toThrow(/SUPABASE_URL: required in production/);
    expect(() => readApiEnvironment({ APP_ENV: 'preview' })).toThrow(/API_DATABASE_URL/);
  });
});
