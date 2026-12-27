import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  approveGrant,
  authenticateAccessToken,
  createAgent,
  createOrganization,
  exchangeCode,
  listConnections,
  listGrants,
  listManageableAgents,
  listSecurityEvents,
  refreshGrant,
  revokeGrant,
  revokeToken,
  withUser,
  type CredentialOwner,
  type Database,
  type Queryable,
} from '../src/index.js';
import { createTestDatabase, type TestDatabase } from '../src/testing.js';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const MEMBER = '00000000-0000-4000-8000-00000000000c';

const RESOURCE = 'https://mcp.example.com/mcp';
const CLIENT = 'https://app.example.com/client.json';
const REDIRECT = 'https://app.example.com/callback';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const denied = { code: '42501' };

let test: TestDatabase;
let api: Database;
let gateway: Database;
let orgA: string;
let ownerA: CredentialOwner;
let ownerB: CredentialOwner;
let counter = 0;

const newHash = () => (counter += 1).toString(16).padStart(64, '0');
const as = <T>(id: string, work: (tx: Queryable) => Promise<T>) =>
  withUser(api, { id, claims: {} }, work);

async function approve(target = ownerA, user = ALICE, codeHash = newHash()) {
  const id = await as(user, (tx) =>
    approveGrant(tx, target, {
      clientId: CLIENT,
      clientName: 'Example',
      redirectUri: REDIRECT,
      providerConfirmed: false,
      scopes: ['mcp:connect', 'mcp:ping'],
      resource: RESOURCE,
      codeHash,
      codeChallenge: CHALLENGE,
    }),
  );
  return { id, codeHash };
}

const newTokens = () => ({ accessHash: newHash(), refreshHash: newHash() });

async function exchange(codeHash: string, patch: Partial<Record<string, string>> = {}) {
  const tokens = newTokens();
  const issued = await exchangeCode(
    gateway,
    {
      codeHash,
      clientId: CLIENT,
      redirectUri: REDIRECT,
      codeChallenge: CHALLENGE,
      resource: RESOURCE,
      ...patch,
    },
    tokens,
  );
  return { issued, ...tokens };
}

async function refresh(refreshHash: string, patch: { clientId?: string; scopes?: string[] } = {}) {
  const tokens = newTokens();
  const issued = await refreshGrant(
    gateway,
    { refreshHash, clientId: CLIENT, resource: RESOURCE, scopes: null, ...patch },
    tokens,
  );
  return { issued, ...tokens };
}

async function connect(target = ownerA, user = ALICE) {
  const { id, codeHash } = await approve(target, user);
  return { id, codeHash, ...(await exchange(codeHash)) };
}

const authenticate = (hash: string, resource = RESOURCE) =>
  authenticateAccessToken(gateway, hash, resource);
const connection = async (agentId = ownerA.agentId) =>
  (await as(ALICE, listConnections)).find((item) => item.agentId === agentId);

const eventKinds = async () =>
  (await as(ALICE, (tx) => listSecurityEvents(tx, ownerA))).map(({ kind }) => kind);

async function register(user: string, organizationId: string, displayName: string) {
  const agent = await as(user, (tx) =>
    createAgent(tx, organizationId, user, { provider: 'anthropic_claude_duet', displayName }),
  );
  return { organizationId, agentId: agent.id };
}

beforeAll(async () => {
  test = await createTestDatabase();
  api = test.asService('platform_api');
  gateway = test.asService('agent_gateway');
  for (const id of [ALICE, BOB, MEMBER]) {
    await test.admin.query('insert into auth.users (id) values ($1)', [id]);
  }
  orgA = (await as(ALICE, (tx) => createOrganization(tx, { name: 'A', slug: 'org-a' }))).id;
  const orgB = (await as(BOB, (tx) => createOrganization(tx, { name: 'B', slug: 'org-b' }))).id;
  await test.admin.query(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'member')`,
    [orgA, MEMBER],
  );
  ownerB = await register(BOB, orgB, 'Bob');
}, 60_000);

// Every test starts with its own agent, so grants from one cannot affect another.
beforeEach(async () => {
  ownerA = await register(ALICE, orgA, `Agent ${(counter += 1)}`);
});

afterAll(() => test.close());

describe('approval', () => {
  it('is limited to owners and admins of the agent’s organization', async () => {
    await expect(approve(ownerA, MEMBER)).rejects.toMatchObject(denied);
    await expect(approve(ownerA, BOB)).rejects.toMatchObject(denied);
    await expect(approve({ organizationId: orgA, agentId: ownerB.agentId })).rejects.toMatchObject({
      code: 'P0002',
    });
    const manageable = async (user: string) =>
      (await as(user, (tx) => listManageableAgents(tx, user))).map((agent) => agent.id);
    expect(await manageable(ALICE)).toContain(ownerA.agentId);
    expect(await manageable(ALICE)).not.toContain(ownerB.agentId);
    expect(await manageable(MEMBER)).toEqual([]);
  });

  it('does not change the link or show up as a connection by itself', async () => {
    await approve();
    expect(await connection()).toMatchObject({ status: 'disconnected', clientName: null });
    expect(await as(ALICE, (tx) => listGrants(tx, ownerA))).toEqual([]);
  });

  it('never exposes the code hash, and hides grants from members and other organizations', async () => {
    await connect();
    await expect(
      as(ALICE, (tx) => tx.query('select code_hash from public.agent_grants')),
    ).rejects.toMatchObject(denied);
    for (const user of [MEMBER, BOB]) {
      expect(await as(user, (tx) => listGrants(tx, ownerA))).toEqual([]);
    }
    expect(await as(ALICE, (tx) => listGrants(tx, ownerA))).toHaveLength(1);
  });

  it('keeps token storage and internal functions out of reach', async () => {
    for (const statement of [
      'select 1 from private.agent_grant_tokens',
      `select private.end_agent_grants('${ownerA.agentId}')`,
      `select private.end_agent_grant('${ownerA.agentId}')`,
      `select private.revoke_agent_token('x', 'x')`,
    ]) {
      await expect(as(ALICE, (tx) => tx.query(statement))).rejects.toMatchObject(denied);
    }
    for (const statement of [
      'select 1 from private.agent_grant_tokens',
      'select 1 from public.agent_grants',
      `select private.end_agent_grant('${ownerA.agentId}')`,
      `select private.revoke_agent_grant('${orgA}', '${ownerA.agentId}', '${ownerA.agentId}')`,
    ]) {
      await expect(gateway.transaction((tx) => tx.query(statement))).rejects.toMatchObject(denied);
    }
  });
});

describe('code exchange', () => {
  it.each([
    ['client', { clientId: 'https://other.example/client.json' }],
    ['redirect address', { redirectUri: 'https://app.example.com/other' }],
    ['code challenge', { codeChallenge: 'x'.repeat(43) }],
    ['resource', { resource: 'https://other.example/mcp' }],
  ])('refuses a different %s and still allows the right one', async (_label, patch) => {
    const { codeHash } = await approve();
    expect((await exchange(codeHash, patch)).issued).toBeNull();
    expect((await exchange(codeHash)).issued).not.toBeNull();
  });

  it('refuses unknown and expired codes', async () => {
    expect((await exchange(newHash())).issued).toBeNull();
    const { id, codeHash } = await approve();
    await test.admin.query(
      `update public.agent_grants set code_expires_at = now() - interval '1 second' where id = $1`,
      [id],
    );
    expect((await exchange(codeHash)).issued).toBeNull();
  });

  it('ends the connection when a code is used twice', async () => {
    const { codeHash, accessHash } = await connect();
    await expect(authenticate(accessHash)).resolves.not.toBeNull();
    expect((await exchange(codeHash)).issued).toBeNull();
    await expect(authenticate(accessHash)).resolves.toBeNull();
    expect(await connection()).toMatchObject({ status: 'revoked', verifiedAt: null });
    expect(await eventKinds()).toEqual(['code_reuse']);
  });

  it('gives a code to only one of two simultaneous requests', async () => {
    const { codeHash } = await approve();
    const results = await Promise.all([exchange(codeHash), exchange(codeHash)]);
    expect(results.filter((result) => result.issued !== null)).toHaveLength(1);
  });

  it('replaces the agent’s earlier connection', async () => {
    const first = await connect();
    const second = await connect();
    await expect(authenticate(first.accessHash)).resolves.toBeNull();
    expect((await refresh(first.refreshHash)).issued).toBeNull();
    await expect(authenticate(second.accessHash)).resolves.not.toBeNull();
  });
});

describe('access tokens', () => {
  it('connect the agent on first use, not before', async () => {
    const { id, accessHash } = await connect();
    expect(await connection()).toMatchObject({ status: 'pending', verifiedAt: null });
    await expect(authenticate(accessHash)).resolves.toMatchObject({
      credentialId: id,
      ...ownerA,
      organizationName: 'A',
      scopes: ['mcp:connect', 'mcp:ping'],
    });
    expect(await connection()).toMatchObject({
      status: 'connected',
      clientName: 'Example',
      providerConfirmed: false,
      canManage: true,
    });
  });

  it('work only for the server they were issued for', async () => {
    const { accessHash, refreshHash } = await connect();
    await expect(authenticate(accessHash, 'https://other.example/mcp')).resolves.toBeNull();
    await expect(authenticate(refreshHash)).resolves.toBeNull();
    expect(await connection()).toMatchObject({ status: 'pending' });
    expect(await eventKinds()).toEqual(['wrong_audience']);
  });

  it('stop working when they expire', async () => {
    const { accessHash } = await connect();
    await test.admin.query(
      `update private.agent_grant_tokens set expires_at = now() where token_hash = $1`,
      [accessHash],
    );
    await expect(authenticate(accessHash)).resolves.toBeNull();
  });

  it('stop working at once when an admin disconnects the agent', async () => {
    const { id, accessHash, refreshHash } = await connect();
    await authenticate(accessHash);
    const otherOwner = as(BOB, (tx) => revokeGrant(tx, ownerB, id));
    await expect(otherOwner).resolves.toBe(false);
    await expect(as(MEMBER, (tx) => revokeGrant(tx, ownerA, id))).rejects.toMatchObject(denied);
    await expect(authenticate(accessHash)).resolves.not.toBeNull();

    await expect(as(ALICE, (tx) => revokeGrant(tx, ownerA, id))).resolves.toBe(true);
    await expect(authenticate(accessHash)).resolves.toBeNull();
    expect((await refresh(refreshHash)).issued).toBeNull();
    expect(await connection()).toMatchObject({ status: 'revoked', clientName: null });
  });

  it('stop working when the agent is disabled, and stay stopped', async () => {
    const { accessHash, refreshHash } = await connect();
    const pending = await approve();
    for (const status of ['disabled', 'active']) {
      await as(ALICE, (tx) =>
        tx.query('update public.agents set status = $1::public.agent_status where id = $2', [
          status,
          ownerA.agentId,
        ]),
      );
      await expect(authenticate(accessHash)).resolves.toBeNull();
      expect((await refresh(refreshHash)).issued).toBeNull();
      expect((await exchange(pending.codeHash)).issued).toBeNull();
    }
  });

  it('can be revoked by the client that holds them, and by no other', async () => {
    const { accessHash, refreshHash } = await connect();
    await revokeToken(gateway, refreshHash, 'https://other.example/client.json');
    await expect(authenticate(accessHash)).resolves.not.toBeNull();
    await revokeToken(gateway, refreshHash, CLIENT);
    await expect(authenticate(accessHash)).resolves.toBeNull();
  });
});

describe('refresh', () => {
  it('rotates tokens and can narrow but not widen the scopes', async () => {
    const first = await connect();
    const second = await refresh(first.refreshHash, { scopes: ['mcp:connect'] });
    expect(second.issued).toMatchObject({ scopes: ['mcp:connect'] });
    await expect(authenticate(second.accessHash)).resolves.toMatchObject({
      scopes: ['mcp:connect'],
    });
    expect((await refresh(second.refreshHash, { scopes: ['admin'] })).issued).toBe(
      'scope_exceeded',
    );
    expect((await refresh(second.refreshHash, { clientId: 'other' })).issued).toBeNull();
    expect((await refresh(second.refreshHash)).issued).toMatchObject({
      scopes: ['mcp:connect', 'mcp:ping'],
    });
  });

  it('tolerates an immediate retry, but ends the connection on a later replay', async () => {
    const first = await connect();
    expect((await refresh(first.refreshHash)).issued).not.toBeNull();
    const retried = await refresh(first.refreshHash);
    expect(retried.issued).not.toBeNull();
    expect(await eventKinds()).toEqual([]);

    await test.admin.query(
      `update private.agent_grant_tokens set used_at = now() - interval '31 seconds'
       where token_hash = $1`,
      [first.refreshHash],
    );
    expect((await refresh(first.refreshHash)).issued).toBeNull();
    await expect(authenticate(retried.accessHash)).resolves.toBeNull();
    expect((await refresh(retried.refreshHash)).issued).toBeNull();
    expect(await eventKinds()).toEqual(['refresh_reuse']);
  });

  it('never outlives the approval', async () => {
    const { id, refreshHash } = await connect();
    await test.admin.query(
      `update public.agent_grants
       set created_at = now() - interval '89 days', expires_at = now() + interval '10 minutes'
       where id = $1`,
      [id],
    );
    const { issued } = await refresh(refreshHash);
    if (issued === null || issued === 'scope_exceeded') throw new Error('refresh failed');
    expect(issued.expiresAt.getTime()).toBeLessThan(Date.now() + 11 * 60_000);
  });
});

it('reports a link that lapsed as disconnected', async () => {
  const { accessHash } = await connect();
  await authenticate(accessHash);
  await test.admin.query(
    `update public.agent_connections set valid_until = now() - interval '1 second'
     where agent_id = $1`,
    [ownerA.agentId],
  );
  expect(await connection()).toMatchObject({ status: 'disconnected' });
});

it('records approvals and revocations in the audit log, without hashes', async () => {
  const { id, codeHash, refreshHash } = await connect();
  const entries = async () => {
    const { rows } = await test.admin.query<{ action: string; actor_id: string | null }>(
      `select action, actor_id, changed_columns from public.audit_logs
       where target_id = $1 order by id`,
      [id],
    );
    return rows;
  };
  const before = await entries();
  expect(before[0]).toMatchObject({ action: 'insert', actor_id: ALICE });
  await refresh(refreshHash);
  expect(await entries()).toEqual(before);
  await as(ALICE, (tx) => revokeGrant(tx, ownerA, id));
  const after = await entries();
  expect(after.at(-1)).toMatchObject({ actor_id: ALICE, changed_columns: ['revoked_at'] });
  expect(JSON.stringify(after)).not.toContain(codeHash);
});
