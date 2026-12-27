# Security implementation report

Modules 00 to 03, 2026-12-25. Module 03 has its own report in
[integrations/muse-security.md](integrations/muse-security.md). The Module 02 specification stops in the middle of its own security
section, so Module 02 is measured here against the Module 00 requirements.

## Requirements

| Requirement                        | How it is met                                                                                                                                                                                   | Tested by                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| No secrets in the frontend         | No `NEXT_PUBLIC_` values. Configuration is server-only, secret keys are rejected at startup, and lint blocks database and credential imports in the web app.                                    | `env.test.ts`, bundle search                |
| No plaintext agent credentials     | Only a SHA-256 hash of a 256-bit random token is stored. The token is returned once. No client role can read the hash.                                                                          | `isolation.test.ts`, `api.test.ts`          |
| Scoped, revocable credentials      | Known scopes only, required expiry of 90 days at most, and revocation that applies to the next request. Disabling an agent revokes all of its tokens.                                           | `isolation.test.ts`, `mcp.test.ts`          |
| Deny by default                    | Default grants removed and RLS on every table. Every `/v1` handler is built by a wrapper that authenticates first. With nothing configured, all is refused.                                     | All suites                                  |
| Validate incoming data             | Strict Zod schemas that reject unknown fields, body size limits, and database constraints.                                                                                                      | `api.test.ts`, `mcp.test.ts`                |
| No cross-organization access       | RLS runs as the caller, and composite foreign keys block references between organizations.                                                                                                      | `isolation.test.ts`, `api.test.ts`          |
| No database credentials for agents | Agents see only MCP tools. The MCP server's database role can only run named functions and read no tables.                                                                                      | `isolation.test.ts`                         |
| Agent messages are untrusted       | Names and text render as plain text. Messages, tasks and approval requests are stored and passed on as data. The server never acts on their content, and says so in its instructions to agents. | `mcp-connections.test.tsx`, `tools.test.ts` |
| No arbitrary command execution     | No tool runs commands, code or URLs, and SQL is fixed and parameterised.                                                                                                                        | Code review                                 |
| No access to private agent memory  | No tool, table or field asks for it.                                                                                                                                                            | Code review                                 |
| No fabricated connections          | The database refuses `connected` without a verification, clients cannot write the status, and the dashboard checks both fields.                                                                 | `isolation.test.ts`, `contracts.test.ts`    |

Also in place: a nonce-based content security policy with no `unsafe` sources in production,
HttpOnly session cookies, host and origin checks on `/mcp`, rate limits, redacted logs, error
messages without internal details, TLS certificate checks for the database outside development, and
an append-only audit log.

## OAuth for agents

| Threat                                         | Protection                                                                                                                        | Tested by                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Stolen authorization code                      | PKCE with S256 only, 2-minute single use, bound to client, redirect address and server. A second use ends the connection.         | `grants.test.ts`                         |
| Stolen refresh token                           | Rotated on each use. A replay after 30 seconds ends the connection.                                                               | `grants.test.ts`                         |
| Token meant for another server                 | Every token is bound to our MCP address and checked on each request.                                                              | `grants.test.ts`, `oauth.test.ts`        |
| Redirect to an attacker                        | Exact match with registered addresses (only a loopback port may differ), https or loopback only. No automatic redirect on errors. | `oauth.test.ts`, `api.test.ts`           |
| Our sign-in address used to redirect elsewhere | It always goes to the dashboard address from the configuration. Only the query comes from the request.                            | `oauth.test.ts`                          |
| Misleading app name                            | The page shows the real destination host, says whether anyone vouches for the name, and strips invisible characters.              | `connections.test.tsx`                   |
| Internal requests through client metadata      | Signed-in people only, public addresses only, checked address is the one connected to, no redirects, 5 seconds, 32 KB.            | `oauth.test.ts`                          |
| Mix-up between servers                         | The issuer is part of every answer (RFC 9207).                                                                                    | `oauth.test.ts`                          |
| A test tool shown as a real provider           | Provider status needs a sign-in address on the vendor's own host.                                                                 | `api.test.ts`, `agent-overview.test.tsx` |

## Tools for agents

| Threat                                    | Protection                                                                                                                                                                                     | Tested by                             |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| An agent claims another identity          | Agent and organization come from the verified credential. Tools have no field for either, and unknown fields are refused.                                                                      | `tools.test.ts`                       |
| An agent uses a tool without permission   | The tool is not listed, the server answers 403, and the database refuses too.                                                                                                                  | `tools.test.ts`                       |
| An agent widens its own permissions       | No tool can. What an app asks for is only shown to the owner, with nothing ticked.                                                                                                             | `api.test.ts`, `connections.test.tsx` |
| Older credentials gain new powers         | New permissions exist only on credentials and connections approved after this change.                                                                                                          | `tools.test.ts`                       |
| Reaching into another organization        | Every lookup includes the caller's organization. Unknown and foreign ids give the same answer.                                                                                                 | `tools.test.ts`                       |
| Replayed or repeated writes               | Required `idempotencyKey`, one record per key, a lock against races.                                                                                                                           | `tools.test.ts`                       |
| Flooding                                  | 60 calls a minute per agent, 20 open approval requests, size limits on all text.                                                                                                               | `tools.test.ts`                       |
| Credential guessing                       | Attempts on a known credential appear on the dashboard, counted per hour so they cannot fill the database.                                                                                     | `tools.test.ts`                       |
| Agents that keep each other talking       | In a meeting only a person's action creates turns, at most three for each agent, and 500 in all, plus one round at the end for the minutes. It ends 20 minutes after the person's last action. | `meetings.test.ts`                    |
| An agent shown as present when it is not  | Presence lasts 8 seconds and is renewed only by an open call. After 45 seconds without one the agent counts as gone.                                                                           | `meetings.test.ts`                    |
| Memory reaching the wrong agent           | An agent gets back only meetings of its own organization that it really joined. People see memory only as members.                                                                             | `meetings.test.ts`                    |
| Running up the bill for natural voices    | Members only, only sentences an agent said in the last 15 minutes, three times each, and a monthly limit counted in the database before anything is sent. The key is only in the API.          | `api.test.ts`                         |
| Text that tries to instruct another agent | It cannot be prevented here. The reading agent is told that the text is untrusted, and its permissions limit the harm.                                                                         | Design                                |

## What was tested, and against what

- Module 02 ran with the production builds of all three apps, Postgres 16 and the official MCP client:
  one client used OAuth and one a fixed credential. They exchanged a message, a task, a result and an
  approval, were refused where they should be, and were revoked from the dashboard. No token was found
  in the database tables or in the logs. A stand-in replaced Supabase Auth.

- The OAuth flow ran end to end with the official MCP client: discovery, registration, browser
  sign-in, approval, tokens, `connection_info`, disconnect. This used the production web build, both
  servers and Postgres 16. A small stand-in issued the person's session in place of Supabase Auth.
- On 2026-12-27 a real Muse and a real Claude chat signed in to the staging deployment on Supabase, Render
  and Vercel, and used tools there.
- **Not tested for OAuth with a real provider:** renewal, a refused tool, revocation, and ChatGPT.

- Row level security ran on two real Postgres engines: embedded Postgres 19 (PGlite) and a
  Postgres 16 server.
- The migrations were also applied by a non-superuser, as on Supabase, to a database whose `auth`
  schema came from Supabase's own open-source Auth server. That server, compiled locally, issued ES256 tokens for a
  full run: browser sign-in, API, database, agent token, MCP `ping`, revocation, sign-out.
- **Not tested:** load, more than one instance per service, and whether rate limits on Render count
  separate visitors separately.

- Module 03 ran against Supabase's local Docker stack, with its real Auth server and Realtime.

## Known limits

1. **Access tokens stay valid until they expire** after sign-out, up to an hour by default. This is
   how Supabase tokens work. Shorten the lifetime in Supabase if that is too long.
2. **Rate limits per network address are per instance** and reset on restart. The limit per agent is in
   the database.
3. **A provider's address proves the vendor, not the product.** Claude Duet and other Claude apps
   return to the same address, so "Connected" means Claude signed in, not Duet in particular.
4. **Attempts with an unknown key or an expired or unknown OAuth token are not on the dashboard**, only
   in the server log. They cannot be tied to an agent, or are part of normal hourly renewal.
5. **An organization can lose its only owner** if that person's account is deleted. The member
   management module should prevent this.
6. **No multi-factor requirement.** Supabase supports it, but the platform does not enforce it.
7. **Audit entries for sign-in activity show `system`**, because no person or tool call is behind them.
   Changes made through tools show the agent.
8. **Connections belong to the organization.** They continue when the person who approved them loses
   the admin role. Another admin can end them.
9. **A fixed credential never shows as "Connected" on the Agents page.** Only OAuth connections do. For
   Muse the page says "Verified by token" after a ping.
10. **A refresh token copied and used within 30 seconds of its owner** is not detected at once. The
    allowance keeps a lost answer from ending a connection.
11. **Tool call records are never deleted.** Decide on a retention period before heavy use.
12. **Calls with invalid input are refused before they are recorded**, so they are not in the activity list.
13. **Changing permissions means connecting again** or issuing a new credential.
14. **Spoken words may leave the browser.** Many browsers send the microphone's sound to their maker
    for recognition, and some voices read text aloud over the network. The page says so. We store only text.
15. **Tokens are not bound to a key (DPoP).** Whoever holds one can use it until it expires or is revoked.
