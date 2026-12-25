/**
 * Test support. Builds a throwaway database from the real migrations.
 *
 * By default this uses PGlite, which is Postgres compiled to WebAssembly and needs no
 * installation. Set TEST_DATABASE_URL to a superuser URL to use a Postgres server instead.
 */
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import type { Database, Queryable } from './database.js';

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url);

/** The parts of a hosted Supabase database that the migrations rely on, including its defaults. */
const SUPABASE_BASELINE = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
create publication supabase_realtime;
`;

export interface TestDatabase {
  /** Full access, for arranging and inspecting data. */
  admin: Queryable;
  /** Connects with the same privileges the API server or MCP server has in production. */
  asService(role: 'platform_api' | 'agent_gateway'): Database;
  close(): Promise<void>;
}

async function readMigrations(): Promise<string[]> {
  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
  if (files.length === 0) throw new Error(`No migrations found in ${MIGRATIONS.href}`);
  return Promise.all(files.map((name) => readFile(new URL(name, MIGRATIONS), 'utf8')));
}

/** Drops from superuser to the service role for one transaction, as a real login would. */
async function runAsService<T>(
  tx: Queryable,
  role: string,
  work: (tx: Queryable) => Promise<T>,
): Promise<T> {
  await tx.query(`set local session authorization ${role}`);
  return work(tx);
}

async function createPgliteTestDatabase(scripts: string[]): Promise<TestDatabase> {
  const lite = await PGlite.create();
  for (const script of scripts) await lite.exec(script);

  return {
    admin: {
      query: (text, values) =>
        lite.transaction(async (tx) => {
          // PGlite does not restore SET LOCAL SESSION AUTHORIZATION at commit like a server does.
          await tx.exec('set session authorization postgres');
          return { rows: (await tx.query(text, values)).rows as never };
        }),
    },
    asService: (role) => ({
      transaction: (work) =>
        lite.transaction((tx) =>
          runAsService(
            {
              query: async (text, values) => ({
                rows: (await tx.query(text, values)).rows as never,
              }),
            },
            role,
            work,
          ),
        ),
      ping: async () => {
        await lite.query('select 1');
      },
      close: () => Promise.resolve(),
    }),
    close: () => lite.close(),
  };
}

async function createServerTestDatabase(url: string, scripts: string[]): Promise<TestDatabase> {
  const name = `platform_test_${randomBytes(6).toString('hex')}`;
  const maintenance = new pg.Client({ connectionString: url });
  await maintenance.connect();
  await maintenance.query(`create database ${name}`);

  const testUrl = new URL(url);
  testUrl.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: testUrl.toString(), max: 5 });
  // Roles are shared by the whole server, so parallel test files must not create them at once.
  await maintenance.query('select pg_advisory_lock(72410)');
  try {
    for (const script of scripts) await pool.query(script);
  } finally {
    await maintenance.query('select pg_advisory_unlock(72410)');
  }

  const wrap = (client: pg.Pool | pg.PoolClient): Queryable => ({
    query: async (text, values) => ({ rows: (await client.query(text, values)).rows as never }),
  });

  return {
    admin: wrap(pool),
    asService: (role) => ({
      async transaction(work) {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const result = await runAsService(wrap(client), role, work);
          await client.query('commit');
          return result;
        } catch (error) {
          await client.query('rollback');
          throw error;
        } finally {
          client.release();
        }
      },
      ping: async () => {
        await pool.query('select 1');
      },
      close: () => Promise.resolve(),
    }),
    async close() {
      await pool.end();
      // Without FORCE: Postgres waits briefly for closing connections instead of killing them.
      await maintenance.query(`drop database ${name}`);
      await maintenance.end();
    },
  };
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const scripts = [SUPABASE_BASELINE, ...(await readMigrations())];
  const url = process.env.TEST_DATABASE_URL;
  return url ? createServerTestDatabase(url, scripts) : createPgliteTestDatabase(scripts);
}
