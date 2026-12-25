# Deployment

Nothing has been deployed. Automatic deploys are off in both `render.yaml` and `vercel.json`, so
connecting the repository does not start one.

## 1. Supabase

1. Create a project. Under **JWT Keys**, confirm that it signs tokens with ES256 or RS256.
2. Turn off public sign-ups until an invitation flow exists. `supabase/config.toml` covers only the
   local stack.
3. Confirm that the exposed API schemas do not include `private`.
4. Apply the migrations with `npx supabase@3.8.0 link` and then `npx supabase@3.8.0 db push`.
5. In a `psql` session, run `alter role platform_api login;` and `alter role agent_gateway login;`,
   then set each password with `\password <role>` so it does not end up in a query log.
6. Test both logins through the pooler before going further. The user name is
   `platform_api.<project-ref>`. Supabase users have reported trouble with custom roles on the
   shared pooler ([one report](https://github.com/orgs/supabase/discussions/52542)). If it fails,
   use a direct connection.

## 2. Render

Create a Blueprint from `render.yaml`. It asks for the secret values once. The plan it names is
paid, so check the price first.

- `TRUST_PROXY_HOPS` is set to 1, which is an assumption. After the first deploy, confirm that rate
  limits count separate visitors separately, and adjust it if not.
- `MCP_PUBLIC_URL` must be identical in both services and is the address agents add, without `/mcp`.
  Changing it later ends every agent connection. `WEB_PUBLIC_URL` is the dashboard's address.
- Run one instance per service. Rate limits are counted in memory.

## 3. Vercel

Import the repository with `apps/web` as the root directory. Set `APP_ENV=production`, `APP_NAME`,
`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `API_URL` and `MCP_URL`. The build stops if one is
missing or if the key is a secret key. Set `git.deploymentEnabled` to `true` in `vercel.json` when
you want automatic deploys.

For preview deployments, use `APP_ENV=preview` and a separate Supabase project.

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
