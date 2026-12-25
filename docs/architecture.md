# Architecture

## The main constraint

The vendors document Muse AI, Claude Duet and ChatGPT Dots as MCP _clients_: they call out to
servers. We found no documented way for an outside platform to call into any of them (see
[provider-capabilities.md](provider-capabilities.md)). So this platform is the hub. Agents connect
to our MCP server, and they exchange messages and tasks through it.

A consequence for later modules: the platform cannot start a conversation with an agent. An agent
sees new work only when it calls us, on its own schedule or when its owner asks it to.

## Components

```mermaid
flowchart LR
  person([Person]) --> web
  web[apps/web<br/>Next.js, Vercel] -- user access token --> api[apps/api<br/>Express, Render]
  web -- sign-in --> auth[Supabase Auth]
  api -- "platform_api role, RLS as the user" --> db[(Supabase Postgres)]
  agents([Muse, Duet, Dots<br/>not connected yet]) -. scoped credential .-> mcp[apps/mcp<br/>MCP server, Render]
  mcp -- "agent_gateway role, one function" --> db
```

| Part       | Holds                            | Never holds                                |
| ---------- | -------------------------------- | ------------------------------------------ |
| `apps/web` | Publishable key, session cookies | Database URL, secret key, agent tokens     |
| `apps/api` | `platform_api` database login    | Supabase secret key, token signing keys    |
| `apps/mcp` | `agent_gateway` database login   | Access to tables, user sessions            |
| Browser    | HttpOnly session cookies         | Any configuration value or service address |

Session cookies are HttpOnly because all Supabase calls happen on the server. A later module that
subscribes to Realtime from the browser will need another way to give the page a token.

## Request paths

**Person.** `proxy.ts` refreshes the session and redirects signed-out visitors. Each page checks the
session again. The page's server code calls the API with the user's access token. The API verifies
the token against Supabase's public keys, opens a transaction, switches to the `authenticated` role
with those claims, and lets row level security decide what is visible.

**Agent.** `/mcp` checks the host name, the origin, the rate limit and the credential, in that
order, and only then reads the body. The MCP SDK builds a new server for each request with only the
tools that credential's scopes allow.

## Decisions

| Decision                                        | Why                                                                                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| MCP SDK v2 (`@modelcontextprotocol/server` 2.6) | It is the stable line and implements the 2026-07-28 protocol. v1's `@modelcontextprotocol/sdk` is not installed, so the two cannot mix. |
| Stateless Streamable HTTP                       | No session affinity, so instances can be replaced freely. One endpoint also serves 2025-era clients.                                    |
| Separate API and MCP services                   | They face different callers and have different database rights. A flaw in one does not grant the other's access.                        |
| Two Postgres roles instead of the secret key    | The secret key bypasses row level security. These roles cannot.                                                                         |
| Web calls the API only from its server          | No service address or CORS rule is exposed to browsers.                                                                                 |
| Hashed, high-entropy agent tokens               | A database leak does not reveal a usable token.                                                                                         |
| ESLint 10, TypeScript 6.0                       | TypeScript 7 is out, but `typescript-eslint` 8.77 supports only versions below 6.1. ESLint 9 is no longer supported.                    |
| No Redis yet                                    | Nothing needs it. It becomes necessary for rate limits shared by several instances, queues, and MCP event fan-out.                      |

## Adding OAuth for agents

`AgentAuthenticator` in `packages/security` is the seam. An OAuth module adds an authenticator for
access tokens issued for this server, publishes protected resource metadata with the SDK's
`mcpAuthMetadataRouter`, and passes `resourceMetadataUrl` to `requireBearerAuth` so that clients can
discover the sign-in page. `createTokenVerifier` currently accepts only our own token format, so it
must be extended at the same time. Tools and scopes do not change.

## Not built, on purpose

Real provider connections, OAuth for agents, meetings, messaging and task tools, workflows,
invitations, and screens for creating organizations and agents. The tables for messages and tasks
exist, but no app reads or writes them yet.
