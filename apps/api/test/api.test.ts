import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createTestDatabase, type TestDatabase } from '@platform/database/testing';
import { authenticateAgent } from '@platform/database';
import { createLogger } from '@platform/http';
import { createClientResolver, registerClient } from '@platform/oauth';
import { createUserTokenVerifier, parseAgentCredential } from '@platform/security';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp, type ApiDependencies } from '../src/app.js';
import { readApiEnvironment } from '../src/env.js';

const SUPABASE_URL = 'https://project.supabase.co';
const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';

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
      scopes: ['mcp:connect'],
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
    verifyUserToken: createUserTokenVerifier(SUPABASE_URL, createLocalJWKSet({ keys: [jwk] })),
  });
}, 60_000);

afterAll(async () => {
  for (const server of servers) server.close();
  await testDatabase.close();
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

  let target: { organizationId: string; agentId: string };

  beforeAll(async () => {
    const created = await call(alice, 'POST', '/v1/organizations', { name: 'C', slug: 'org-c' });
    const organizationId = created.body.organization.id;
    const agent = await call(alice, 'POST', `/v1/organizations/${organizationId}/agents`, {
      provider: 'anthropic_claude_duet',
      displayName: 'Duet',
    });
    target = { organizationId, agentId: agent.body.agent.id };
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
    expect(() => readApiEnvironment({})).toThrow(/SUPABASE_URL: required in production/);
    expect(() => readApiEnvironment({ APP_ENV: 'preview' })).toThrow(/API_DATABASE_URL/);
  });
});
