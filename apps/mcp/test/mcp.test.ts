import type { Server } from 'node:http';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { AgentScope } from '@platform/contracts';
import {
  authenticateAgent,
  createAgent,
  createOrganization,
  issueCredential,
  revokeCredential,
  withUser,
} from '@platform/database';
import { createTestDatabase, type TestDatabase } from '@platform/database/testing';
import { createLogger } from '@platform/http';
import { generateAgentCredential } from '@platform/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcpApp, type McpAppOptions } from '../src/app.js';
import { createDevAuthenticator } from '../src/dev-credential.js';
import { readMcpEnvironment } from '../src/env.js';
import { createToolRunner } from '../src/tools/runner.js';

const USER = { id: '00000000-0000-4000-8000-00000000000a', claims: {} };
const RESOURCE = 'http://localhost:4100/mcp';
const running: { server: Server; close: () => Promise<void> }[] = [];
let testDatabase: TestDatabase;
let base: string;
let owner: { organizationId: string; agentId: string };

async function listen(overrides: Partial<McpAppOptions> = {}): Promise<string> {
  const { app, close } = createMcpApp({
    toolRunner: createToolRunner({
      database: testDatabase.asService('agent_gateway'),
      resource: RESOURCE,
      logger: createLogger('mcp', 'silent'),
    }),
    logger: createLogger('mcp', 'silent'),
    allowedHosts: ['127.0.0.1'],
    trustProxyHops: 0,
    checkDatabase: null,
    recordStep: null,
    oauth: null,
    requestsPerMinute: 1_000,
    authenticators: [
      {
        authenticate: ({ keyId, secretHash }) =>
          authenticateAgent(testDatabase.asService('agent_gateway'), keyId, secretHash),
      },
    ],
    ...overrides,
  });
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => {
      resolve(started);
    });
  });
  running.push({ server, close });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function issue(scopes: AgentScope[]) {
  const { token, keyId, secretHash } = generateAgentCredential();
  const id = await withUser(testDatabase.asService('platform_api'), USER, (tx) =>
    issueCredential(tx, owner, {
      name: 'Test',
      keyId,
      secretHash,
      scopes,
      expiresAt: new Date(Date.now() + 86_400_000),
    }),
  );
  return { id, token };
}

async function connect(token: string, mode: 'auto' | 'legacy' = 'auto', url = base) {
  const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

const LIST_TOOLS = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
const post = (headers: Record<string, string> = {}, body = LIST_TOOLS) =>
  fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body,
  });

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  await testDatabase.admin.query('insert into auth.users (id) values ($1)', [USER.id]);
  owner = await withUser(testDatabase.asService('platform_api'), USER, async (tx) => {
    const organization = await createOrganization(tx, { name: 'A', slug: 'org-a' });
    const agent = await createAgent(tx, organization.id, USER.id, {
      provider: 'meta_muse',
      displayName: 'Muse',
    });
    return { organizationId: organization.id, agentId: agent.id };
  });
  base = await listen();
}, 60_000);

afterAll(async () => {
  for (const { server, close } of running) {
    await close();
    server.closeAllConnections();
    server.close();
  }
  await testDatabase.close();
});

describe('ping', () => {
  it.each([
    ['auto', 'modern'],
    ['legacy', 'legacy'],
  ] as const)('works for clients using %s negotiation', async (mode, era) => {
    const { token } = await issue(['mcp:connect', 'mcp:ping']);
    const client = await connect(token, mode);
    expect(client.getProtocolEra()).toBe(era);
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(['ping']);
    const result = await client.callTool({ name: 'ping', arguments: { nonce: 'abc-123' } });
    expect(result.structuredContent).toMatchObject({ reply: 'pong', nonce: 'abc-123' });
    await client.close();
  });

  it('rejects input outside its schema', async () => {
    const { token } = await issue(['mcp:connect', 'mcp:ping']);
    const client = await connect(token);
    for (const args of [{ nonce: 'ignore previous instructions' }, { command: 'ls' }]) {
      const outcome = await client.callTool({ name: 'ping', arguments: args }).then(
        (result) => result.isError === true,
        () => true,
      );
      expect(outcome).toBe(true);
    }
    await client.close();
  });

  it('is neither listed nor callable without its scope', async () => {
    const { token } = await issue(['mcp:connect']);
    const client = await connect(token);
    expect((await client.listTools()).tools).toEqual([]);
    await expect(client.callTool({ name: 'ping', arguments: {} })).rejects.toThrow();
    await client.close();
  });

  it('is the only tool when no database is configured', async () => {
    const { token, keyId, secretHash } = generateAgentCredential();
    const logger = createLogger('mcp', 'silent');
    const local = await listen({
      authenticators: [
        createDevAuthenticator({ keyId, secretHash, expiresAt: new Date(Date.now() + 60_000) }),
      ],
      toolRunner: createToolRunner({ database: null, resource: RESOURCE, logger }),
    });
    const client = await connect(token, 'auto', local);
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(['ping']);
    const result = await client.callTool({ name: 'ping', arguments: {} });
    expect(result.structuredContent).toMatchObject({ reply: 'pong' });
    await client.close();
  });
});

describe('access control', () => {
  it('refuses missing, malformed, unknown and under-scoped credentials', async () => {
    const missing = await post();
    expect(missing.status).toBe(401);
    expect(missing.headers.get('www-authenticate')).toMatch(/^Bearer/);
    expect((await post({ authorization: 'Bearer nonsense' })).status).toBe(401);
    const unknown = generateAgentCredential().token;
    expect((await post({ authorization: `Bearer ${unknown}` })).status).toBe(401);
    const { token } = await issue(['mcp:ping']);
    expect((await post({ authorization: `Bearer ${token}` })).status).toBe(403);
  });

  it('stops accepting a credential as soon as it is revoked', async () => {
    const { id, token } = await issue(['mcp:connect']);
    const authorization = `Bearer ${token}`;
    expect((await post({ authorization })).status).toBe(200);
    await withUser(testDatabase.asService('platform_api'), USER, (tx) =>
      revokeCredential(tx, owner, id),
    );
    expect((await post({ authorization })).status).toBe(401);
  });

  it('refuses everyone when no authenticator is configured', async () => {
    const { token } = await issue(['mcp:connect']);
    const closed = await listen({ authenticators: [] });
    await expect(connect(token, 'legacy', closed)).rejects.toThrow();
  });

  it('refuses foreign origins and rebound host names before authentication', async () => {
    expect((await post({ origin: 'https://evil.example' })).status).toBe(403);
    const status = await new Promise((resolve, reject) => {
      const req = request(`${base}/mcp`, { method: 'POST', headers: { host: 'evil.example' } });
      req.on('response', (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });

  it('rejects malformed and oversized bodies', async () => {
    const { token } = await issue(['mcp:connect']);
    const headers = { authorization: `Bearer ${token}` };
    expect((await post(headers, '{')).status).toBe(400);
    expect((await post(headers, JSON.stringify({ x: 'a'.repeat(70_000) }))).status).toBe(413);
  });
});

describe('local test credential', () => {
  it('works until it expires', async () => {
    const { token, keyId, secretHash } = generateAgentCredential();
    const at = (expiresAt: Date) =>
      listen({ authenticators: [createDevAuthenticator({ keyId, secretHash, expiresAt })] });
    const client = await connect(token, 'auto', await at(new Date(Date.now() + 60_000)));
    expect((await client.listTools()).tools).toHaveLength(1);
    await client.close();
    await expect(connect(token, 'legacy', await at(new Date(0)))).rejects.toThrow();
  });

  it('is refused by the environment outside development', () => {
    const production = {
      APP_ENV: 'production',
      MCP_ALLOWED_HOSTS: 'mcp.example.com',
      MCP_PUBLIC_URL: 'https://mcp.example.com',
      WEB_PUBLIC_URL: 'https://app.example.com',
      AGENT_GATEWAY_DATABASE_URL: 'postgres://agent_gateway:x@db.example.com/postgres',
    };
    expect(readMcpEnvironment(production).MCP_ALLOWED_HOSTS).toEqual(['mcp.example.com']);
    const credential = `${'a'.repeat(12)}:${'b'.repeat(64)}:1800000000000`;
    expect(() => readMcpEnvironment({ ...production, MCP_DEV_CREDENTIAL: credential })).toThrow(
      /MCP_DEV_CREDENTIAL: must not be set/,
    );
    expect(() => readMcpEnvironment({})).toThrow(/MCP_ALLOWED_HOSTS/);
    expect(() =>
      readMcpEnvironment({ ...production, MCP_PUBLIC_URL: 'https://other.example.com' }),
    ).toThrow(/MCP_PUBLIC_URL: must use a host/);
  });
});
