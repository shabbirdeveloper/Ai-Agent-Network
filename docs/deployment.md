# Deployment

Nothing has been deployed. Automatic deploys are off in both `render.yaml` and `vercel.json`, so
connecting the repository does not start one.

## 1. Supabase

1. Create a project. Under **JWT Keys**, confirm that it signs tokens with ES256 or RS256.
2. Turn off public sign-ups until an invitation flow exists. `supabase/config.toml` covers only the
   local stack.
3. Realtime needs no setup: the migrations add the tables to its publication. Confirm that the exposed
   API schemas do not include `private`.
4. Download the CA certificate from the database settings, under **SSL Configuration**. Copy the
   **Session pooler** address from **Connect**. Then run this on your own computer:

   ```sh
   npx pnpm@10.28.0 install
   node scripts/staging-database.mjs <path to the certificate>
   ```

   It applies the migrations, gives `platform_api` and `agent_gateway` a login with a random password,
   and checks both logins through the pooler. The addresses for Render go to `.env.staging.local`,
   which git ignores. Running it again replaces both passwords.

   To do it by hand, use `npx supabase@3.8.0 link` and `db push`, then `alter role <role> login;`
   and `\password <role>` in `psql`, which keeps the password out of the query log. Through the
   pooler the user name is `platform_api.<project-ref>`.

Supabase users have reported trouble with custom roles on the shared pooler
([one report](https://github.com/orgs/supabase/discussions/52542)). Both roles do work through
Supavisor 2.10.6, the same pooler software, in a local Supabase stack (2026-12-25). The hosted pooler
is not proven until the script passes there. If it fails, use a direct connection.

## 2. Render

Create a Blueprint from `render.yaml`, or from `render.staging.yaml` for a test copy. It asks for the secret values once. The plan it names is
paid, so check the price first.

- `TRUST_PROXY_HOPS` is set to 1, which is an assumption. After the first deploy, confirm that rate
  limits count separate visitors separately, and adjust it if not.
- `MCP_PUBLIC_URL` must be identical in both services and is the address agents add, without `/mcp`.
  Changing it later ends every agent connection. `WEB_PUBLIC_URL` is the dashboard's address and is
  needed in both services.
- Run one instance per service. Rate limits are counted in memory.

## 3. Vercel

Import the repository with `apps/web` as the root directory. Set `APP_ENV=production`, `APP_NAME`,
`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `API_URL` and `MCP_URL`. The build stops if one is
missing or if the key is a secret key. Set `git.deploymentEnabled` to `true` in `vercel.json` when
you want automatic deploys.

For preview deployments, use `APP_ENV=preview` and a separate Supabase project.

## Staging, for the first test with a real agent

This needs your approval first, because it puts the server on the public internet. It also needs an
account at Supabase, Render and Vercel. Prices were checked on 2026-12-25, so check them again.

| Service  | Free option                                  | Limit that matters here                                                                                                | Paid option          |
| -------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Supabase | $0                                           | Pauses after a week without use. The direct database address is IPv6 only.                                             | Pro, from $25/month  |
| Render   | $0 for both services (`render.staging.yaml`) | Sleeps after 15 minutes. Waking takes about a minute, so Muse may give up on the first call. 750 hours a month in all. | $7/month each        |
| Vercel   | $0 (Hobby)                                   | For personal, non-commercial use                                                                                       | Pro, about $20/month |

1. Create a **separate** Supabase project and follow section 1. Turn off sign-ups and create your own user.
2. Render connects over IPv4, so on Supabase's free plan use the session pooler (port 5432), as in
   section 1. If its login check fails, Supabase's paid IPv4 add-on gives a direct address.
3. In Render, create a Blueprint and enter `render.staging.yaml` as its path. If the first call from Muse
   times out, change `plan` of the MCP service to `0.5c-512mb`, or open `/health/ready` just before.
4. In Vercel, set the values from section 3 with `APP_ENV=preview`. Turn off Deployment Protection for
   this address, or Muse's sign-in cannot open the approval page for people without a Vercel login.
   Live updates use one open request per page, up to 300 seconds. The page falls back to a refresh
   every 15 seconds if the plan ends it earlier.
5. Work through "Before going live", then follow
   [integrations/muse-testing.md](integrations/muse-testing.md).

To remove it all, delete the Blueprint's services, the Vercel project and the Supabase project.

## Before going live

- [ ] `/health/ready` returns `ready` on both services.
- [ ] `/v1/organizations` without a token returns 401.
- [ ] `/mcp` without a credential returns 401 with a `resource_metadata` address that loads over https,
      and with one lists only the tools that were granted.
- [ ] A user in one organization cannot see another's agents.
- [ ] Branch protection requires the CI workflow.

## Rotation and rollback

- **Agent token:** revoke it and issue a new one. Revocation applies to the next request.
- **Database password:** set a new one with `\password`, update Render, and redeploy.
- **Code:** redeploy the previous release. Migrations only move forward, so write a new migration to
  undo one.
