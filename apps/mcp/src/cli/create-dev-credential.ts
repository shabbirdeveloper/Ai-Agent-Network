/** Creates a local test credential. Prints the token once and stores only its hash in .env. */
import { existsSync } from 'node:fs';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { generateAgentCredential } from '@platform/security';

const LIFETIME_DAYS = 7;
const envFile = new URL('../../.env', import.meta.url);
const exampleFile = new URL('../../.env.example', import.meta.url);

if (!existsSync(envFile)) await copyFile(exampleFile, envFile);
const current = await readFile(envFile, 'utf8');

if (!/^APP_ENV=development\s*$/m.test(current)) {
  console.error('apps/mcp/.env is not set to APP_ENV=development. No credential was created.');
  process.exit(1);
}

const { token, keyId, secretHash } = generateAgentCredential();
const expiresAt = Date.now() + LIFETIME_DAYS * 86_400_000;
const line = `MCP_DEV_CREDENTIAL=${keyId}:${secretHash}:${expiresAt}`;
const updated = /^MCP_DEV_CREDENTIAL=.*$/m.test(current)
  ? current.replace(/^MCP_DEV_CREDENTIAL=.*$/m, line)
  : `${current.trimEnd()}\n${line}\n`;
await writeFile(envFile, updated, { mode: 0o600 });

console.log(`Local test credential, valid for ${LIFETIME_DAYS} days. It is shown only once:

  ${token}

Restart the MCP server, then test it:

  PowerShell:  $env:MCP_AGENT_TOKEN="${token}"; pnpm run mcp:ping
  bash:        MCP_AGENT_TOKEN="${token}" pnpm run mcp:ping`);
