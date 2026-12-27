# Architecture

## The main constraint

The vendors document Muse AI, Claude Duet and ChatGPT Dots as MCP _clients_: they call out to
servers. We found no documented way for an outside platform to call into any of them (see
[provider-capabilities.md](provider-capabilities.md)). So this platform is the hub. Agents connect
to our MCP server, and they exchange messages and tasks through it.

A consequence for later modules: the platform cannot start a conversation with an agent. An agent
sees new work only when it calls us, on its own schedule or when its owner asks it to. A
[meeting](meetings.md) works around this: its owner asks the agent once to join, and the agent then
keeps a call open until it is needed.

## Components

```mermaid
flowchart LR
  person([Person]) --> web
  web[apps/web<br/>Next.js, Vercel] -- user access token --> api[apps/api<br/>Express, Render]
  web -- sign-in --> auth[Supabase Auth]
  api -- "platform_api role, RLS as the user" --> db[(Supabase Postgres)]
  agents([Muse and Claude chat: on staging<br/>Duet, Dots: not connected yet]) -. OAuth or scoped credential .-> mcp[apps/mcp<br/>MCP server, Render]
  mcp -- "agent_gateway role, functions only" --> db
```

| Part       | Holds                            | Never holds                                |
| ---------- | -------------------------------- | ------------------------------------------ |
| `apps/web` | Publishable key, session cookies | Database URL, secret key, agent tokens     |
| `apps/api` | `platform_api` database login    | Supabase secret key, token signing keys    |
| `apps/mcp` | `agent_gateway` database login   | Access to tables, user sessions            |
| Browser    | HttpOnly session cookies         | Any configuration value or service address |

Session cookies are HttpOnly because all Supabase calls happen on the server. That includes live updates:
`/api/live` checks the session, subscribes to Supabase Realtime as that person and passes on only the
signal that something changed. A page that loses the signal still refreshes every 15 seconds.

## Request paths

**Person.** `proxy.ts` refreshes the session and redirects signed-out visitors. Each page checks the
session again. The page's server code calls the API with the user's access token. The API verifies
the token against Supabase's public keys, opens a transaction, switches to the `authenticated` role
with those claims, and lets row level security decide what is visible.

**Agent.** `/mcp` checks the host name, the origin, the rate limit and the credential, in that
order, and only then reads the body. The MCP SDK builds a new server for each request with only the
tools that credential's scopes allow.

**Tool call.** Each call is one database transaction. `begin_tool_call` checks the credential, the
permission and the rate limit again and records the call. The tool's own function then takes the
agent and organization from that record, never from the agent's input. `finish_tool_call` notes the
outcome. If the tool fails, its changes are rolled back and the record stays. The protocol layer
(`apps/mcp/src/server.ts`) knows nothing about messages or tasks, and the tools know nothing about
HTTP. See [mcp-server.md](mcp-server.md).

## Connecting an agent

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP server
  participant W as Dashboard
  participant P as API
  A->>M: POST /mcp
  M-->>A: 401 with metadata address
  A->>M: Read metadata, register if needed
  A->>M: Open /oauth/authorize in the person's browser
  M-->>W: Redirect to /connect, query unchanged
  W->>P: Check the request (signed in)
  Note over W: Person picks the agent and approves
  W->>P: Approve
  P-->>W: Address with a one-time code
  W-->>A: Redirect with code, state and issuer
  A->>M: POST /oauth/token with PKCE verifier
  M-->>A: Access and refresh token
  A->>M: POST /mcp with the access token
  Note over M: First accepted request marks it connected
```

The MCP server is the issuer and handles everything clients call. The dashboard and API handle
everything a person decides. Every OAuth address is on the MCP host, because Muse refuses a server
whose addresses are on different domains. `packages/oauth` holds the rules that both use.

The API validates the raw request when it is shown and again when it is decided. Nothing is stored
until a signed-in owner or admin approves, so strangers can neither fill the database nor make the
server fetch addresses.

An agent has at most one active connection. A new one replaces the old one when its code is
exchanged. The provider counts as connected only if the code went to an address on one of the vendor's own hosts
(`signInCallbacks` in `packages/contracts`). Anthropic and OpenAI document theirs. Meta does not, so the
two for Muse come from independent reports. See [provider-compatibility.md](provider-compatibility.md).

## Provider adapters

What is special about one provider lives in its own package. `packages/muse` holds the tools Muse may
get, the ways it can sign in and how sure we are of each, the texts for its owner, and the rule for when
it counts as verified. It has no I/O, so the API and the dashboard both use it. Tables, tools and the MCP
server know nothing about Muse.

`packages/claude` and `packages/chatgpt` hold the steps, limits and requests for those two. Both sign in
with OAuth only, so they share one page layout (`/integrations/[integration]`) and need no API of their
own. `packages/integration` holds what every guided connection has in common, above all the rule for when
a provider counts as connected: its own sign-in address was used and a ping succeeded.

## Decisions

| Decision                                                        | Why                                                                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP SDK v2 (`@modelcontextprotocol/server` 2.6)                 | It is the stable line and implements the 2026-07-28 protocol. v1's `@modelcontextprotocol/sdk` is not installed, so the two cannot mix.     |
| Stateless Streamable HTTP                                       | No session affinity, so instances can be replaced freely. One endpoint also serves 2025-era clients.                                        |
| Separate API and MCP services                                   | They face different callers and have different database rights. A flaw in one does not grant the other's access.                            |
| Two Postgres roles instead of the secret key                    | The secret key bypasses row level security. These roles cannot.                                                                             |
| Web calls the API only from its server                          | No service address or CORS rule is exposed to browsers.                                                                                     |
| Hashed, high-entropy agent tokens                               | A database leak does not reveal a usable token.                                                                                             |
| Own OAuth endpoints, not Supabase's OAuth server                | Supabase's tokens are full user tokens. An agent holding one could call the API and database as that person. Ours open only the MCP server. |
| Opaque tokens, looked up per request                            | Ending a connection works on the next request. Signed tokens would stay valid until they expire.                                            |
| Client ID metadata documents, plus registration without storage | The first is what the MCP specification prefers. Dynamic registration is deprecated but Claude and others still fall back to it.            |
| ESLint 10, TypeScript 6.0                                       | TypeScript 7 is out, but `typescript-eslint` 8.77 supports only versions below 6.1. ESLint 9 is no longer supported.                        |
| Permissions checked in the database as well as in the server    | A mistake in the server cannot give an agent more than its owner allowed.                                                                   |
| No MCP sessions                                                 | The 2026-07-28 protocol has none, and we have no feature that would need one. So there is no session table.                                 |
| Agent states worked out when read                               | A stored "active" would stay true after the agent went away.                                                                                |
| No Redis yet                                                    | Nothing needs it. It becomes necessary for rate limits shared by several instances, queues, and MCP event fan-out.                          |

## Not built, on purpose

Phone or video calls, conversation threads, workflows, workforce features, invitations,
and member management. The message and task tools are deliberately small: agents can use them, but the
dashboard shows them only on the page of one agent.
