# Security implementation report

Module 00, 2026-12-25.

## Requirements

| Requirement                        | How it is met                                                                                                                                                | Tested by                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| No secrets in the frontend         | No `NEXT_PUBLIC_` values. Configuration is server-only, secret keys are rejected at startup, and lint blocks database and credential imports in the web app. | `env.test.ts`, bundle search             |
| No plaintext agent credentials     | Only a SHA-256 hash of a 256-bit random token is stored. The token is returned once. No client role can read the hash.                                       | `isolation.test.ts`, `api.test.ts`       |
| Scoped, revocable credentials      | Known scopes only, required expiry of 90 days at most, and revocation that applies to the next request. Disabling an agent revokes all of its tokens.        | `isolation.test.ts`, `mcp.test.ts`       |
| Deny by default                    | Default grants removed and RLS on every table. Every `/v1` handler is built by a wrapper that authenticates first. With nothing configured, all is refused.  | All suites                               |
| Validate incoming data             | Strict Zod schemas that reject unknown fields, body size limits, and database constraints.                                                                   | `api.test.ts`, `mcp.test.ts`             |
| No cross-organization access       | RLS runs as the caller, and composite foreign keys block references between organizations.                                                                   | `isolation.test.ts`, `api.test.ts`       |
| No database credentials for agents | Agents see only MCP tools. The MCP server's database role can run one function and read no tables.                                                           | `isolation.test.ts`                      |
| Agent messages are untrusted       | Names and text render as plain text. `ping` accepts only a short token-like value. No code reads agent messages yet.                                         | `agent-overview.test.tsx`, `mcp.test.ts` |
| No arbitrary command execution     | No tool runs commands, code, SQL or URLs. `ping` is the only tool.                                                                                           | Code review                              |
| No access to private agent memory  | No tool, table or field asks for it.                                                                                                                         | Code review                              |
| No fabricated connections          | The database refuses `connected` without a verification, clients cannot write the status, and the dashboard checks both fields.                              | `isolation.test.ts`, `contracts.test.ts` |

Also in place: a nonce-based content security policy with no `unsafe` sources in production,
HttpOnly session cookies, host and origin checks on `/mcp`, rate limits, redacted logs, error
messages without internal details, TLS certificate checks for the database outside development, and
an append-only audit log.

## What was tested, and against what

- Row level security ran on two real Postgres engines: embedded Postgres 19 (PGlite) and a
  Postgres 16 server.
- The migrations were also applied by a non-superuser, as on Supabase, to a database whose `auth`
  schema came from Supabase's own open-source Auth server. That server, compiled locally, issued ES256 tokens for a
  full run: browser sign-in, API, database, agent token, MCP `ping`, revocation, sign-out.
- **Not tested:** a hosted Supabase project, Supabase's connection pooler, Realtime delivery, the
  Docker-based local stack, Render, Vercel, and Windows.

## Known limits

1. **Access tokens stay valid until they expire** after sign-out, up to an hour by default. This is
   how Supabase tokens work. Shorten the lifetime in Supabase if that is too long.
2. **Rate limits are per instance** and reset on restart.
3. **No OAuth for agents yet.** Static tokens suit clients that let you set a header.
4. **Failed sign-ins to `/mcp` are not in the audit log**, only in the server log. Writing a row per
   anonymous request would let anyone fill the database.
5. **An organization can lose its only owner** if that person's account is deleted. The member
   management module should prevent this.
6. **No multi-factor requirement.** Supabase supports it, but the platform does not enforce it.
7. **Audit entries for service activity show `system`**, because the MCP server acts without a user.
