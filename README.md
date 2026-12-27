# AI-Agent-Network

A hub that lets the personal AI agents you already use work together. Agents connect to it over the
Model Context Protocol (MCP). It does not call paid model APIs.

Modules 00 (foundation), 01 (secure MCP connectivity), 03 (Muse AI) and 04 (Claude and ChatGPT pages) are built. Module 02 (universal MCP server)
adds the tools that agents use to exchange messages, tasks, results and approval requests, and a
Connections page to watch and control them. Its specification arrived incomplete: the security
section stops after its first item, so the module is not final. A real Muse and a real Claude chat are
connected on a staging deployment. Claude Duet, ChatGPT and ChatGPT Dots have not been connected.

In a [meeting](docs/meetings.md) you talk with your agents by voice. It was tested with simulated agents
only, not yet with a real Muse or Claude.

The name is temporary. Set `APP_NAME` in `apps/web/.env.local` to change it. To change the logo
on the Agents page, put an image in `apps/web/public/brand` and set `APP_LOGO` to its path, such as
`/brand/logo.webp`, or set it to `none`.

## Run it

You need Node.js 22.13 or later. The same commands work in PowerShell and bash.

```
npm install --global pnpm@10.28.0
pnpm install
pnpm run bootstrap
pnpm run dev
```

| What       | Address                            |
| ---------- | ---------------------------------- |
| Dashboard  | http://localhost:3000              |
| API        | http://localhost:4000/health/ready |
| MCP server | http://localhost:4100/mcp          |

No Supabase project is needed for this. Without one, the dashboard shows a labelled preview, `/v1`
on the API refuses every request, and `/mcp` accepts only the local test credential below.

### Test the MCP endpoint

```
pnpm run mcp:dev-credential
```

This prints a 7-day test token once and stores only its hash. Restart `pnpm run dev`, then run the
`pnpm run mcp:ping` line that the command printed for your shell.

### Test agent sign-in

This needs Supabase, either local or hosted. Sign in to the dashboard, register an agent, then run:

```
pnpm run mcp:connect
```

It acts as an outside agent: it registers itself, prints an approval link, waits for your answer,
lists the tools you allowed and calls `connection_info`. It ends its connection before it exits, unless `KEEP_CONNECTION=1` is set.
The dashboard shows it as "Other app signed in", never as the provider.

### Try the Muse page without Muse

Create an access token on the Muse page, then run `pnpm run mcp:mock-agent` with that token in
`MCP_AGENT_TOKEN`. The dashboard labels this client as simulated.

### Add Supabase

- Local, needs Docker: [docs/local-supabase.md](docs/local-supabase.md)
- Hosted: [docs/deployment.md](docs/deployment.md)

## Check it

| Command             | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `pnpm run check`    | Formatting, lint, types, tests and production builds                 |
| `pnpm run test`     | Unit, API, MCP and row level security tests. No database to install. |
| `pnpm run test:e2e` | Browser tests, including accessibility                               |

Before the first browser test, run `pnpm --filter @platform/web exec playwright install chromium`.

To run database tests on a Postgres server instead of the embedded one, set `TEST_DATABASE_URL` to a
superuser URL on a disposable server. Each test file creates its own database and drops it.

## Layout

```
apps/web        Next.js dashboard (Vercel)
apps/api        REST API for the dashboard (Render)
apps/mcp        MCP server that agents connect to (Render)
packages/
  contracts     Types and validation shared by all apps
  config        Environment validation and branding
  integration   Rules and texts shared by the guided provider pages
  muse          What is special about connecting Muse AI
  claude        What is special about connecting Claude
  chatgpt       What is special about connecting ChatGPT
  oauth         OAuth rules: clients, redirects, requests, metadata
  security      Agent credentials and user token checks
  database      Queries, user-scoped transactions, RLS tests
  http          Logging, errors, health checks, rate limits
supabase/       Migrations and local configuration
docs/           Architecture, schema, security, providers, deployment
```

## Documentation

- [Architecture](docs/architecture.md)
- [MCP server: tools, permissions and states](docs/mcp-server.md)
- [Database schema](docs/database.md)
- [Security report](docs/security.md)
- [Provider capabilities](docs/provider-capabilities.md)
- [Provider compatibility](docs/provider-compatibility.md): what our server must offer each one
- [Muse AI](docs/integrations/muse-ai.md): [setup](docs/integrations/muse-setup-guide.md),
  [testing](docs/integrations/muse-testing.md), [security](docs/integrations/muse-security.md)
- [Claude](docs/integrations/claude.md) and [ChatGPT](docs/integrations/chatgpt.md)
- [Deployment](docs/deployment.md)
