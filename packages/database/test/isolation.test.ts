import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  authenticateAgent,
  createAgent,
  createOrganization,
  issueCredential,
  listAgents,
  listConnections,
  listCredentials,
  listOrganizations,
  revokeCredential,
  withUser,
  type Database,
  type Queryable,
} from '../src/index.js';
import { createTestDatabase, type TestDatabase } from '../src/testing.js';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const MEMBER = '00000000-0000-4000-8000-00000000000c';
const VIEWER = '00000000-0000-4000-8000-00000000000d';

const TENANT_TABLES = [
  'organizations',
  'organization_members',
  'agents',
  'agent_connections',
  'messages',
  'tasks',
  'audit_logs',
];
const ALL_TABLES = [
  'users',
  ...TENANT_TABLES,
  'agent_credentials',
  'agent_grants',
  // Isolation of these is tested in apps/mcp/test/tools.test.ts.
  'agent_status_reports',
  'agent_work',
  'approval_requests',
  'connection_steps',
  'meeting_entries',
  'meeting_participants',
  'meeting_turns',
  'meetings',
  'security_events',
  'task_results',
  'tool_invocations',
];

const denied = { code: '42501' };
const days = (count: number) => new Date(Date.now() + count * 86_400_000);
const keyId = (n: number) => n.toString(16).padStart(12, '0');
const hash = (n: number) => n.toString(16).padStart(64, '0');

let test: TestDatabase;
let api: Database;
let gateway: Database;
let orgA: string;
let orgB: string;
let agentA: string;
let agentB: string;

const as = <T>(id: string, work: (tx: Queryable) => Promise<T>) =>
  withUser(api, { id, claims: {} }, work);

beforeAll(async () => {
  test = await createTestDatabase();
  api = test.asService('platform_api');
  gateway = test.asService('agent_gateway');

  for (const id of [ALICE, BOB, MEMBER, VIEWER]) {
    await test.admin.query('insert into auth.users (id) values ($1)', [id]);
  }
  orgA = (await as(ALICE, (tx) => createOrganization(tx, { name: 'A', slug: 'org-a' }))).id;
  orgB = (await as(BOB, (tx) => createOrganization(tx, { name: 'B', slug: 'org-b' }))).id;
  await test.admin.query(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'member'), ($1, $3, 'viewer')`,
    [orgA, MEMBER, VIEWER],
  );
  const newAgent = (user: string, org: string) =>
    as(user, (tx) => createAgent(tx, org, user, { provider: 'meta_muse', displayName: 'Muse' }));
  agentA = (await newAgent(ALICE, orgA)).id;
  agentB = (await newAgent(BOB, orgB)).id;
  for (const [user, org] of [
    [ALICE, orgA],
    [BOB, orgB],
  ] as const) {
    await as(user, async (tx) => {
      await tx.query(
        `insert into public.messages (organization_id, sender_type, sender_user_id, body)
         values ($1, 'user', $2, 'hello')`,
        [org, user],
      );
      await tx.query(
        `insert into public.tasks (organization_id, title, created_by) values ($1, 'Task', $2)`,
        [org, user],
      );
    });
  }
}, 60_000);

afterAll(() => test.close());

describe('table protection', () => {
  it('has row level security enabled on every public table', async () => {
    const { rows } = await test.admin.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class
       where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname`,
    );
    expect(rows.map((row) => row.relname)).toEqual([...ALL_TABLES].sort());
    expect(rows.every((row) => row.relrowsecurity)).toBe(true);
  });

  it('gives anonymous visitors no table privileges', async () => {
    const { rows } = await test.admin.query(
      `select 1 from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`,
    );
    expect(rows).toEqual([]);
  });

  it('gives the service roles no direct table access', async () => {
    for (const database of [api, gateway]) {
      for (const table of ALL_TABLES) {
        await expect(
          database.transaction((tx) => tx.query(`select 1 from public.${table}`)),
        ).rejects.toMatchObject(denied);
      }
    }
  });

  it('does not let the MCP server role act as a user', async () => {
    await expect(
      gateway.transaction((tx) => tx.query('set local role authenticated')),
    ).rejects.toMatchObject(denied);
  });

  it('does not let the API role read credentials or authenticate agents', async () => {
    await expect(authenticateAgent(api, keyId(1), hash(1))).rejects.toMatchObject(denied);
  });
});

describe('organization isolation', () => {
  it.each(TENANT_TABLES)('hides other organizations’ rows in %s', async (table) => {
    const column = table === 'organizations' ? 'id' : 'organization_id';
    const { rows } = await as(ALICE, (tx) =>
      tx.query<{ org: string }>(`select ${column} as org from public.${table}`),
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.org))).toEqual(new Set([orgA]));
  });

  it('shows profiles only to people who share an organization', async () => {
    const visible = async (user: string) => {
      const { rows } = await as(user, (tx) =>
        tx.query<{ id: string }>('select id from public.users order by id'),
      );
      return rows.map((row) => row.id);
    };
    expect(await visible(ALICE)).toEqual([ALICE, MEMBER, VIEWER]);
    expect(await visible(BOB)).toEqual([BOB]);
  });

  it('returns nothing from repository functions for another organization', async () => {
    await as(ALICE, async (tx) => {
      expect(await listAgents(tx, orgB)).toEqual([]);
      expect(await listCredentials(tx, { organizationId: orgB, agentId: agentB })).toEqual([]);
      expect((await listOrganizations(tx, ALICE)).map((org) => org.id)).toEqual([orgA]);
      expect((await listConnections(tx)).map((item) => item.agentId)).toEqual([agentA]);
    });
  });

  it('blocks writes into another organization', async () => {
    await expect(
      as(ALICE, (tx) =>
        createAgent(tx, orgB, ALICE, { provider: 'meta_muse', displayName: 'Intruder' }),
      ),
    ).rejects.toMatchObject(denied);
    await expect(
      as(ALICE, (tx) =>
        tx.query(
          `insert into public.messages (organization_id, sender_type, sender_user_id, body)
           values ($1, 'user', $2, 'x')`,
          [orgB, ALICE],
        ),
      ),
    ).rejects.toMatchObject(denied);
    const { rows } = await as(ALICE, (tx) =>
      tx.query(`update public.tasks set title = 'x' where organization_id = $1 returning id`, [
        orgB,
      ]),
    );
    expect(rows).toEqual([]);
  });

  it('refuses references to another organization’s agent, even for an administrator', async () => {
    await expect(
      as(ALICE, (tx) =>
        tx.query(
          `insert into public.tasks (organization_id, title, created_by, assigned_agent_id)
           values ($1, 'x', $2, $3)`,
          [orgA, ALICE, agentB],
        ),
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('does not carry one user’s identity into the next transaction', async () => {
    await as(ALICE, (tx) => tx.query('select 1'));
    const { rows } = await api.transaction((tx) =>
      tx.query<{ role: string; claims: string | null }>(
        `select current_user::text as role, current_setting('request.jwt.claims', true) as claims`,
      ),
    );
    expect(rows[0]?.role).toBe('platform_api');
    expect(rows[0]?.claims ?? '').toBe('');
  });
});

describe('roles and impersonation', () => {
  it('stops members and viewers from managing agents or credentials', async () => {
    for (const user of [MEMBER, VIEWER]) {
      await expect(
        as(user, (tx) => createAgent(tx, orgA, user, { provider: 'meta_muse', displayName: user })),
      ).rejects.toMatchObject(denied);
      await expect(
        as(user, (tx) => revokeCredential(tx, { organizationId: orgA, agentId: agentA }, agentA)),
      ).rejects.toMatchObject(denied);
      const { rows } = await as(user, (tx) => tx.query('select id from public.audit_logs'));
      expect(rows).toEqual([]);
    }
  });

  it('stops viewers from posting', async () => {
    await expect(
      as(VIEWER, (tx) =>
        tx.query(
          `insert into public.messages (organization_id, sender_type, sender_user_id, body)
           values ($1, 'user', $2, 'x')`,
          [orgA, VIEWER],
        ),
      ),
    ).rejects.toMatchObject(denied);
  });

  it('stops people from posting as someone else or as an agent', async () => {
    await expect(
      as(MEMBER, (tx) =>
        tx.query(
          `insert into public.messages (organization_id, sender_type, sender_user_id, body)
           values ($1, 'user', $2, 'x')`,
          [orgA, ALICE],
        ),
      ),
    ).rejects.toMatchObject(denied);
    await expect(
      as(ALICE, (tx) =>
        tx.query(
          `insert into public.messages (organization_id, sender_type, body) values ($1, 'agent', 'x')`,
          [orgA],
        ),
      ),
    ).rejects.toMatchObject(denied);
  });

  it('stops anyone from changing roles or joining an organization directly', async () => {
    for (const statement of [
      `update public.organization_members set role = 'owner'`,
      `insert into public.organization_members (organization_id, user_id) values ('${orgB}', '${ALICE}')`,
      `delete from public.organization_members`,
      `delete from public.organizations`,
    ]) {
      await expect(as(ALICE, (tx) => tx.query(statement))).rejects.toMatchObject(denied);
    }
  });
});

describe('agent connections', () => {
  it('start disconnected', async () => {
    const [connection] = await as(ALICE, (tx) => listConnections(tx));
    expect(connection).toMatchObject({ status: 'disconnected', verifiedAt: null });
  });

  it('cannot be marked connected by an owner', async () => {
    await expect(
      as(ALICE, (tx) =>
        tx.query(`update public.agent_connections set status = 'connected', verified_at = now()`),
      ),
    ).rejects.toMatchObject(denied);
  });

  it('cannot be connected without a verification, even with full access', async () => {
    await expect(
      test.admin.query(`update public.agent_connections set status = 'connected'`),
    ).rejects.toMatchObject({ code: '23514' });
  });
});

describe('agent credentials', () => {
  const owner = () => ({ organizationId: orgA, agentId: agentA });
  const issue = (n: number, user = ALICE, target = owner(), expiresAt = days(30)) =>
    as(user, (tx) =>
      issueCredential(tx, target, {
        name: `Key ${n}`,
        keyId: keyId(n),
        secretHash: hash(n),
        scopes: ['mcp:connect'],
        expiresAt,
      }),
    );

  it('authenticates, then stops working as soon as it is revoked', async () => {
    const id = await issue(1);
    await expect(authenticateAgent(gateway, keyId(1), hash(1))).resolves.toMatchObject({
      credentialId: id,
      agentId: agentA,
      organizationId: orgA,
      scopes: ['mcp:connect'],
    });
    await expect(authenticateAgent(gateway, keyId(1), hash(2))).resolves.toBeNull();
    expect(await as(ALICE, (tx) => revokeCredential(tx, owner(), id))).toBe(true);
    await expect(authenticateAgent(gateway, keyId(1), hash(1))).resolves.toBeNull();
  });

  it('never exposes the stored hash, not even to an owner', async () => {
    await expect(
      as(ALICE, (tx) => tx.query('select secret_hash from public.agent_credentials')),
    ).rejects.toMatchObject(denied);
    await expect(
      as(ALICE, (tx) => tx.query('select * from public.agent_credentials')),
    ).rejects.toMatchObject(denied);
  });

  it('cannot be issued or revoked across organizations', async () => {
    const id = await issue(3);
    await expect(issue(4, BOB)).rejects.toMatchObject(denied);
    await expect(issue(5, ALICE, { organizationId: orgA, agentId: agentB })).rejects.toMatchObject({
      code: 'P0002',
    });
    const revokedByBob = await as(BOB, (tx) =>
      revokeCredential(tx, { organizationId: orgB, agentId: agentB }, id),
    );
    expect(revokedByBob).toBe(false);
    await expect(authenticateAgent(gateway, keyId(3), hash(3))).resolves.not.toBeNull();
  });

  it('rejects expired credentials and lifetimes over the limit', async () => {
    await issue(6);
    await test.admin.query(
      `update public.agent_credentials
       set created_at = now() - interval '2 days', expires_at = now() - interval '1 second'
       where key_id = $1`,
      [keyId(6)],
    );
    await expect(authenticateAgent(gateway, keyId(6), hash(6))).resolves.toBeNull();
    await expect(issue(7, ALICE, owner(), days(120))).rejects.toMatchObject({ code: '23514' });
  });

  it('are revoked when the agent is disabled', async () => {
    const agent = await as(ALICE, (tx) =>
      createAgent(tx, orgA, ALICE, { provider: 'openai_chatgpt_dots', displayName: 'Temporary' }),
    );
    const target = { organizationId: orgA, agentId: agent.id };
    await issue(8, ALICE, target);
    const setStatus = (status: string) =>
      as(ALICE, (tx) =>
        tx.query('update public.agents set status = $1::public.agent_status where id = $2', [
          status,
          agent.id,
        ]),
      );
    await setStatus('disabled');
    await expect(issue(9, ALICE, target)).rejects.toMatchObject({ code: 'P0002' });
    await setStatus('active');
    await expect(authenticateAgent(gateway, keyId(8), hash(8))).resolves.toBeNull();
  });
});

describe('audit log', () => {
  it('records who did what without recording values', async () => {
    const { rows } = await as(ALICE, (tx) =>
      tx.query<Record<string, unknown>>(
        `select * from public.audit_logs where target_table = 'agent_credentials'`,
      ),
    );
    expect(rows.some((row) => row.action === 'insert' && row.actor_id === ALICE)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain(hash(1));
  });

  it('does not record routine last-used updates', async () => {
    const { rows } = await test.admin.query(
      `select 1 from public.audit_logs where 'last_used_at' = any (changed_columns)`,
    );
    expect(rows).toEqual([]);
  });

  it('cannot be written or changed, even with full access', async () => {
    await expect(
      as(ALICE, (tx) => tx.query('delete from public.audit_logs')),
    ).rejects.toMatchObject(denied);
    await expect(test.admin.query('delete from public.audit_logs')).rejects.toMatchObject(denied);
  });
});

it('publishes only the intended tables to Realtime', async () => {
  const { rows } = await test.admin.query<{ tablename: string }>(
    `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`,
  );
  expect(rows.map((row) => row.tablename)).toEqual([
    'agent_connections',
    'agents',
    'connection_steps',
    'messages',
    'security_events',
    'task_results',
    'tasks',
    'tool_invocations',
  ]);
});
