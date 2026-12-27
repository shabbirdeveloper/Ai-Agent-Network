import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from '@modelcontextprotocol/client';
import {
  approveGrant,
  createAgent,
  createOrganization,
  listConnections,
  listGrants,
  revokeGrant,
  withUser,
} from '@platform/database';
import { createTestDatabase, type TestDatabase } from '@platform/database/testing';
import { createLogger } from '@platform/http';
import {
  authorizationResponseUrl,
  checkAuthorizationRequest,
  createClientResolver,
  generateSecret,
  mcpResource,
} from '@platform/oauth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcpApp } from '../src/app.js';
import { LocalOAuthProvider } from '../src/cli/local-client.js';
import { createOAuthService } from '../src/oauth/service.js';
import { createToolRunner } from '../src/tools/runner.js';

const USER = { id: '00000000-0000-4000-8000-00000000000a', claims: {} };
const WEB = 'http://localhost:3000';
const CALLBACK = 'http://127.0.0.1:5000/callback';

let testDatabase: TestDatabase;
let server: Server;
let closeMcp: () => Promise<void>;
let origin: string;
let owner: { organizationId: string; agentId: string };

const asUser: <T>(work: Parameters<typeof withUser<T>>[2]) => Promise<T> = (work) =>
  withUser(testDatabase.asService('platform_api'), USER, work);

/** Follows the browser's first step, from the address in the metadata to the dashboard. */
async function openApprovalPage(authorizationUrl: URL): Promise<URL> {
  const response = await fetch(authorizationUrl, { redirect: 'manual' });
  expect(response.status).toBe(302);
  return new URL(response.headers.get('location') ?? '');
}

/** Stands in for the dashboard: checks the request like the API does, then approves it. */
async function approve(approvalUrl: URL): Promise<URL> {
  const authorizationServer = {
    issuer: origin,
    resource: mcpResource(origin),
    scopes: ['mcp:connect' as const, 'mcp:ping' as const],
    resolveClient: createClientResolver(),
  };
  const check = await checkAuthorizationRequest(approvalUrl.search.slice(1), authorizationServer);
  if (!check.ok) throw new Error(check.message);
  const { request } = check;
  const code = generateSecret('code');
  await asUser((tx) =>
    approveGrant(tx, owner, {
      clientId: request.client.id,
      clientName: request.client.name,
      redirectUri: request.redirectUri,
      providerConfirmed: false,
      scopes: request.scopes,
      resource: authorizationServer.resource,
      codeHash: code.hash,
      codeChallenge: request.codeChallenge,
    }),
  );
  return new URL(authorizationResponseUrl(origin, request, { code: code.value }));
}

const newClient = (mode: 'auto' | 'legacy') =>
  new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode } });

const connectWith = async (provider: LocalOAuthProvider, mode: 'auto' | 'legacy' = 'auto') => {
  const client = newClient(mode);
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), { authProvider: provider }),
  );
  return client;
};

/** Runs discovery, registration and sign-in with the official client. */
async function signIn(mode: 'auto' | 'legacy' = 'auto') {
  const provider = new LocalOAuthProvider(CALLBACK);
  const transport = new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), {
    authProvider: provider,
  });
  await expect(newClient(mode).connect(transport)).rejects.toThrow(UnauthorizedError);
  if (!provider.authorizationUrl) throw new Error('no sign-in was requested');
  const answer = await approve(await openApprovalPage(provider.authorizationUrl));
  await transport.finishAuth(answer.searchParams);
  return provider;
}

const status = async () => (await asUser(listConnections))[0]?.status;

const postForm = (path: string, values: Record<string, string>) =>
  fetch(`${origin}${path}`, { method: 'POST', body: new URLSearchParams(values) });

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  await testDatabase.admin.query('insert into auth.users (id) values ($1)', [USER.id]);
  owner = await asUser(async (tx) => {
    const organization = await createOrganization(tx, { name: 'Acme', slug: 'acme' });
    const agent = await createAgent(tx, organization.id, USER.id, {
      provider: 'anthropic_claude_duet',
      displayName: 'My Duet',
    });
    return { organizationId: organization.id, agentId: agent.id };
  });

  // The app needs its own address, so the server starts listening first.
  server = createServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { app, close } = createMcpApp({
    toolRunner: createToolRunner({
      database: testDatabase.asService('agent_gateway'),
      resource: mcpResource(origin),
      logger: createLogger('mcp', 'silent'),
    }),
    logger: createLogger('mcp', 'silent'),
    allowedHosts: ['127.0.0.1'],
    trustProxyHops: 0,
    authenticators: [],
    checkDatabase: null,
    requestsPerMinute: 1_000,
    recordStep: null,
    oauth: {
      mcpOrigin: origin,
      webOrigin: WEB,
      scopes: ['mcp:connect'],
      service: createOAuthService(testDatabase.asService('agent_gateway'), mcpResource(origin)),
    },
  });
  closeMcp = close;
  server.on('request', app);
}, 60_000);

afterAll(async () => {
  await closeMcp();
  server.closeAllConnections();
  server.close();
  await testDatabase.close();
});

describe('sign-in with the official MCP client', () => {
  it.each(['auto', 'legacy'] as const)('connects with %s negotiation', async (mode) => {
    const provider = await signIn(mode);
    expect(provider.authorizationUrl?.origin).toBe(origin);
    expect(await status()).toBe('pending');

    const client = await connectWith(provider, mode);
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(['connection_info']);
    const info = await client.callTool({ name: 'connection_info', arguments: {} });
    expect(info.structuredContent).toEqual({
      agentName: 'My Duet',
      organizationName: 'Acme',
      scopes: ['mcp:connect'],
    });
    expect(await status()).toBe('connected');
    await client.close();
  });

  it('renews an expired access token without asking again', async () => {
    const provider = await signIn();
    const before = provider.tokens()?.access_token;
    await testDatabase.admin.query(
      `update private.agent_grant_tokens set expires_at = now() where kind = 'access'`,
    );
    const client = await connectWith(provider);
    expect((await client.listTools()).tools).toHaveLength(1);
    expect(provider.tokens()?.access_token).not.toBe(before);
    await client.close();
  });

  it('loses access as soon as the agent is disconnected', async () => {
    const provider = await signIn();
    const client = await connectWith(provider);
    const [grant] = await asUser((tx) => listGrants(tx, owner));
    if (!grant) throw new Error('no grant was stored');
    await asUser((tx) => revokeGrant(tx, owner, grant.id));
    await expect(client.listTools()).rejects.toThrow();
    expect(await status()).toBe('revoked');
  });
});

describe('OAuth endpoints', () => {
  it('point an anonymous client to the metadata', async () => {
    const response = await fetch(`${origin}/mcp`, { method: 'POST' });
    expect(response.status).toBe(401);
    const challenge = response.headers.get('www-authenticate') ?? '';
    const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge)?.[1] ?? '';
    expect(challenge).toContain('scope="mcp:connect"');
    expect(await (await fetch(metadataUrl)).json()).toMatchObject({
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
    });
    const metadata = await fetch(`${origin}/.well-known/oauth-authorization-server`);
    expect(await metadata.json()).toMatchObject({
      scopes_supported: expect.arrayContaining(['mcp:connect', 'offline_access']) as string[],
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });

  it('are all on the issuer host, which Muse requires', async () => {
    const response = await fetch(`${origin}/.well-known/oauth-authorization-server`);
    const metadata = (await response.json()) as Record<string, unknown>;
    const endpoints = Object.entries(metadata).filter(([name]) => name.endsWith('_endpoint'));
    expect(endpoints).toHaveLength(4);
    for (const [, address] of endpoints) expect(new URL(String(address)).origin).toBe(origin);
  });

  it.each([
    '',
    '?state=a%2Bb%26c&scope=mcp%3Aconnect+mcp%3Aping',
    '?redirect_uri=https%3A%2F%2Fevil.example&next=//evil.example',
    '?a=1?b=@evil.example',
  ])('send people only to the dashboard, with the query unchanged: %s', async (query) => {
    const response = await fetch(`${origin}/oauth/authorize${query}`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('location')).toBe(`${WEB}/connect${query}`);
  });

  it('refuse token requests that are malformed or not allowed', async () => {
    const error = async (values: Record<string, string>) => {
      const response = await postForm('/oauth/token', values);
      expect(response.status).toBe(400);
      expect(response.headers.get('cache-control')).toBe('no-store');
      return ((await response.json()) as { error: string }).error;
    };
    const exchange = {
      grant_type: 'authorization_code',
      client_id: 'x',
      code: generateSecret('code').value,
      redirect_uri: CALLBACK,
      code_verifier: 'v'.repeat(43),
    };
    expect(await error({})).toBe('invalid_request');
    expect(await error({ grant_type: 'client_credentials' })).toBe('unsupported_grant_type');
    expect(await error({ grant_type: 'refresh_token' })).toBe('invalid_request');
    expect(await error(exchange)).toBe('invalid_grant');
    expect(await error({ ...exchange, resource: 'https://other.example/mcp' })).toBe(
      'invalid_target',
    );
    expect(
      await error({ grant_type: 'refresh_token', client_id: 'x', refresh_token: 'nonsense' }),
    ).toBe('invalid_grant');
  });

  it('refuse unsafe registrations', async () => {
    const register = (body: unknown) =>
      fetch(`${origin}/oauth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await register({ redirect_uris: [CALLBACK] })).status).toBe(201);
    const refused = await register({ redirect_uris: ['http://evil.example/callback'] });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: 'invalid_redirect_uri' });
  });

  it('let a client end its own connection', async () => {
    const provider = await signIn();
    const token = provider.tokens()?.refresh_token ?? '';
    const client_id = provider.clientInformation()?.client_id ?? '';
    expect((await postForm('/oauth/revoke', { token: 'unknown', client_id })).status).toBe(200);
    expect((await postForm('/oauth/revoke', { token, client_id })).status).toBe(200);
    await expect(connectWith(provider)).rejects.toThrow(UnauthorizedError);
  });
});
