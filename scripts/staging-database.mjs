/**
 * Prepares the database of a hosted Supabase project for the API and MCP servers:
 *
 *   node scripts/staging-database.mjs <path to the project's CA certificate>
 *
 * It applies the migrations that are missing, gives the two service roles a login with a new random
 * password, and proves that both can log in through the address you enter. The results go to
 * .env.staging.local, which git ignores. No password is printed or sent in readable form.
 *
 * Running it again is safe, but it replaces both passwords, so Render needs the new values. To add
 * new migrations and leave the passwords and .env.staging.local alone, add --migrations-only.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';

const root = new URL('../', import.meta.url);
const MIGRATIONS = new URL('supabase/migrations/', root);
const OUTPUT = new URL('.env.staging.local', root);
const SERVICES = [
  { role: 'platform_api', variable: 'API_DATABASE_URL' },
  { role: 'agent_gateway', variable: 'AGENT_GATEWAY_DATABASE_URL' },
];
const LOGIN_ATTEMPTS = 6;

/** A problem the person can fix. It is shown without a stack trace. */
class SetupError extends Error {}

function loadPg() {
  try {
    return createRequire(new URL('packages/database/package.json', root))('pg');
  } catch {
    throw new SetupError('Install the packages first: npx pnpm@10.28.0 install');
  }
}

async function ask() {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const lines = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
  const answers = lines[Symbol.asyncIterator]();
  const question = async (text, { hidden = false } = {}) => {
    process.stdout.write(text);
    muted = hidden;
    const { value } = await answers.next();
    muted = false;
    if (hidden) process.stdout.write('\n');
    if (!value?.trim()) throw new SetupError('Nothing was entered.');
    return value.trim();
  };
  try {
    const address = await question('Session pooler address (leave [YOUR-PASSWORD] as it is): ');
    const password = await question('Database password (not shown): ', { hidden: true });
    return { address, password };
  } finally {
    lines.close();
  }
}

function parseAddress(address) {
  // Not parsed as a URL, because the dashboard's password placeholder is not valid in one.
  const match = /^postgres(?:ql)?:\/\/([^:@/]+)(?::.*)?@([^@/:]+)(?::(\d+))?\/([^?]+)/.exec(
    address,
  );
  if (!match) throw new SetupError('That is not a postgresql:// address.');
  const [, user, host, port = '5432', database] = match;
  if (user !== 'postgres' && !user.startsWith('postgres.')) {
    throw new SetupError('The address must log in as "postgres".');
  }
  if (port === '6543') {
    throw new SetupError('Port 6543 is the transaction pooler. Copy the session pooler address.');
  }
  return { user, host, port: Number(port), database, suffix: user.slice('postgres'.length) };
}

/** What Postgres stores for a password. Sending this keeps the password out of the query log. */
function scramVerifier(password) {
  const iterations = 4096;
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const hmac = (text) => createHmac('sha256', salted).update(text).digest();
  const storedKey = createHash('sha256').update(hmac('Client Key')).digest('base64');
  const serverKey = hmac('Server Key').toString('base64');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey}:${serverKey}`;
}

async function applyMigrations(client) {
  // The same table the Supabase CLI keeps, so "supabase db push" continues from here later.
  await client.query('create schema if not exists supabase_migrations');
  await client.query(`create table if not exists supabase_migrations.schema_migrations
    (version text not null primary key, statements text[], name text)`);
  const { rows } = await client.query('select version from supabase_migrations.schema_migrations');
  const applied = new Set(rows.map((row) => row.version));

  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
  for (const file of files) {
    const [, version, name] = /^(\d+)_(.+)\.sql$/.exec(file);
    if (applied.has(version)) {
      console.log(`  already applied  ${file}`);
      continue;
    }
    const sql = await readFile(new URL(file, MIGRATIONS), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query(
        'insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)',
        [version, [sql], name],
      );
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw new SetupError(`${file} failed and was undone: ${error.message}`);
    }
    console.log(`  applied          ${file}`);
  }
}

/** The API accepts only tokens that are signed with an asymmetric key. */
async function checkSigningKeys(projectRef) {
  const address = `https://${projectRef}.supabase.co/auth/v1/.well-known/jwks.json`;
  let algorithms;
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    algorithms = (await response.json()).keys.map((key) => key.alg);
  } catch (error) {
    console.log(`  not checked      ${address} (${error.message})`);
    return;
  }
  if (algorithms.includes('ES256') || algorithms.includes('RS256')) {
    console.log(`  works            ${algorithms.join(', ')}`);
  } else {
    console.log('  ACTION NEEDED    Rotate to an ES256 key under Project Settings > JWT Keys.');
  }
}

async function main() {
  const { Client } = loadPg();
  const options = process.argv.slice(2);
  const migrationsOnly = options.includes('--migrations-only');
  const [certificatePath, ...unknown] = options.filter((option) => option !== '--migrations-only');
  if (!certificatePath || certificatePath.startsWith('--') || unknown.length > 0) {
    throw new SetupError(
      'Usage: node scripts/staging-database.mjs <path to the CA certificate> [--migrations-only]',
    );
  }
  const certificate = await readFile(certificatePath, 'utf8').catch(() => {
    throw new SetupError(`Cannot read ${certificatePath}`);
  });
  if (!certificate.includes('-----BEGIN CERTIFICATE-----')) {
    throw new SetupError(`${certificatePath} is not a PEM certificate.`);
  }

  const { address, password } = await ask();
  const { user, host, port, database, suffix } = parseAddress(address);
  const loopback = host === 'localhost' || host === '127.0.0.1';
  const connect = async (login, secret) => {
    const client = new Client({
      host,
      port,
      database,
      user: login,
      password: secret,
      ssl: loopback ? false : { ca: certificate, rejectUnauthorized: true },
      connectionTimeoutMillis: 15_000,
    });
    // A dropped connection also rejects the query in progress, which is where it is reported.
    client.on('error', () => {});
    await client.connect();
    return client;
  };

  const admin = await connect(user, password).catch((error) => {
    throw new SetupError(`Could not log in as ${user}: ${error.message}`);
  });
  const logins = SERVICES.map((service) => ({
    ...service,
    user: `${service.role}${suffix}`,
    password: randomBytes(32).toString('hex'),
  }));
  try {
    console.log('Migrations');
    await applyMigrations(admin);
    if (migrationsOnly) {
      console.log('\nDone. The passwords were not changed.');
      return;
    }
    for (const login of logins) {
      await admin.query(
        `alter role ${login.role} with login password '${scramVerifier(login.password)}'`,
      );
    }
  } finally {
    await admin.end();
  }

  // Written before the check, so that the file never holds passwords that have been replaced.
  const values = logins.map(
    (login) =>
      `${login.variable}=postgresql://${login.user}:${login.password}@${host}:${port}/${database}`,
  );
  values.push(`DATABASE_CA_CERT=${certificate.trim().replaceAll(/\r?\n/g, '\\n')}`);
  await writeFile(OUTPUT, `${values.join('\n')}\n`, { mode: 0o600 });

  console.log('Logins');
  for (const login of logins) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const client = await connect(login.user, login.password);
        try {
          const { rows } = await client.query('select current_user as role');
          if (rows[0].role !== login.role) throw new Error(`logged in as ${rows[0].role}`);
        } finally {
          await client.end();
        }
        break;
      } catch (error) {
        // A pooler can remember the previous password for a short time.
        if (attempt === LOGIN_ATTEMPTS) {
          throw new SetupError(`${login.role} could not log in through ${host}: ${error.message}`);
        }
        await delay(5_000);
      }
    }
    console.log(`  works            ${login.role}`);
  }

  if (suffix && !loopback) {
    console.log('Token signing keys');
    await checkSigningKeys(suffix.slice(1));
  }

  console.log('\nDone. The values for Render are in .env.staging.local. Do not share that file.');
}

main().catch((error) => {
  console.error(`\n${error instanceof SetupError ? `Stopped: ${error.message}` : error.stack}`);
  process.exitCode = 1;
});
