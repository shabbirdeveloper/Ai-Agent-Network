# Security implementation report

Modules 00 and 01, 2026-12-25.

## Requirements

| Requirement                        | How it is met                                                                                                                                                | Tested by                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| No secrets in the frontend         | No `NEXT_PUBLIC_` values. Configuration is server-only, secret keys are rejected at startup, and lint blocks database and credential imports in the web app. | `env.test.ts`, bundle search             |
| No plaintext agent credentials     | Only a SHA-256 hash of a 256-bit random token is stored. The token is returned once. No client role can read the hash.                                       | `isolation.test.ts`, `api.test.ts`       |
| Scoped, revocable credentials      | Known scopes only, required expiry of 90 days at most, and revocation that applies to the next request. Disabling an agent revokes all of its tokens.        | `isolation.test.ts`, `mcp.test.ts`       |
| Deny by default                    | Default grants removed and RLS on every table. Every `/v1` handler is built by a wrapper that authenticates first. With nothing configured, all is refused.  | All suites                               |
| Validate incoming data             | Strict Zod schemas that reject unknown fields, body size limits, and database constraints.                                                                   | `api.test.ts`, `mcp.test.ts`             |
| No cross-organization access       | RLS runs as the caller, and composite foreign keys block references between organizations.                                                                   | `isolation.test.ts`, `api.test.ts`       |
| No database credentials for agents | Agents see only MCP tools. The MCP server's database role can run five functions and read no tables.                                                         | `isolation.test.ts`                      |
| Agent messages are untrusted       | Names and text render as plain text. `ping` accepts only a short token-like value. No code reads agent messages yet.                                         | `agent-overview.test.tsx`, `mcp.test.ts` |
| No arbitrary command execution     | No tool runs commands, code, SQL or URLs. `ping` and `connection_info` are the only tools.                                                                   | Code review                              |
| No access to private agent memory  | No tool, table or field asks for it.                                                                                                                         | Code review                              |
| No fabricated connections          | The database refuses `connected` without a verification, clients cannot write the status, and the dashboard checks both fields.                              | `isolation.test.ts`, `contracts.test.ts` |

Also in place: a nonce-based content security policy with no `unsafe` sources in production,
HttpOnly session cookies, host and origin checks on `/mcp`, rate limits, redacted logs, error
messages without internal details, TLS certificate checks for the database outside development, and
an append-only audit log.

## OAuth for agents

| Threat                                    | Protection                                                                                                                        | Tested by                                |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Stolen authorization code                 | PKCE with S256 only, 2-minute single use, bound to client, redirect address and server. A second use ends the connection.         | `grants.test.ts`                         |
| Stolen refresh token                      | Rotated on each use. A replay after 30 seconds ends the connection.                                                               | `grants.test.ts`                         |
| Token meant for another server            | Every token is bound to our MCP address and checked on each request.                                                              | `grants.test.ts`, `oauth.test.ts`        |
| Redirect to an attacker                   | Exact match with registered addresses (only a loopback port may differ), https or loopback only. No automatic redirect on errors. | `oauth.test.ts`, `api.test.ts`           |
| Misleading app name                       | The page shows the real destination host, says whether anyone vouches for the name, and strips invisible characters.              | `connections.test.tsx`                   |
| Internal requests through client metadata | Signed-in people only, public addresses only, checked address is the one connected to, no redirects, 5 seconds, 32 KB.            | `oauth.test.ts`                          |
| Mix-up between servers                    | The issuer is part of every answer (RFC 9207).                                                                                    | `oauth.test.ts`                          |
| A test tool shown as a real provider      | Provider status needs the vendor's documented sign-in address.                                                                    | `api.test.ts`, `agent-overview.test.tsx` |

## What was tested, and against what

- The OAuth flow ran end to end with the official MCP client: discovery, registration, browser
  sign-in, approval, tokens, `connection_info`, disconnect. This used the production web build, both
  servers and Postgres 16. A small stand-in issued the person's session in place of Supabase Auth.
- **Not tested for OAuth:** any real provider, a live download of a client metadata document, and
  hosted Supabase.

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
3. **A provider's address proves the vendor, not the product.** Claude Duet and other Claude apps
   return to the same address, so "Connected" means Claude signed in, not Duet in particular.
4. **Failed sign-ins to `/mcp` are not in the audit log**, only in the server log. Writing a row per
   anonymous request would let anyone fill the database.
5. **An organization can lose its only owner** if that person's account is deleted. The member
   management module should prevent this.
6. **No multi-factor requirement.** Supabase supports it, but the platform does not enforce it.
7. **Audit entries for service activity show `system`**, because the MCP server acts without a user.
8. **Connections belong to the organization.** They continue when the person who approved them loses
   the admin role. Another admin can end them.
9. **Static tokens do not change an agent's status.** Only OAuth connections do.
10. **A refresh token copied and used within 30 seconds of its owner** is not detected at once. The
    allowance keeps a lost answer from ending a connection.
