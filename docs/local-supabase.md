# Local Supabase

This runs Supabase's own local stack in Docker. It was not run while building Module 00, because
Docker was not available there. The [security report](security.md) lists what was tested instead.

1. Create a signing key. The API accepts only asymmetric tokens, and older local setups sign with a
   shared secret. This writes a private key to `supabase/signing_keys.json`, which git ignores.

   ```
   npx supabase@3.8.0 gen signing-key --algorithm ES256 --append
   ```

2. Start the stack. This also applies the migrations.

   ```
   npx supabase@3.8.0 start
   ```

3. Turn on login for the two service roles. Open the local Studio's SQL editor and run this with
   two different passwords:

   ```sql
   alter role platform_api with login password '<api password>';
   alter role agent_gateway with login password '<gateway password>';
   ```

4. Add these values:

   | File                  | Variable                     | Value                                                                  |
   | --------------------- | ---------------------------- | ---------------------------------------------------------------------- |
   | `apps/web/.env.local` | `SUPABASE_URL`               | `http://localhost:54321`                                               |
   | `apps/web/.env.local` | `SUPABASE_PUBLISHABLE_KEY`   | Publishable key printed by `supabase status`                           |
   | `apps/api/.env`       | `SUPABASE_URL`               | `http://localhost:54321`                                               |
   | `apps/api/.env`       | `API_DATABASE_URL`           | `postgres://platform_api:<api password>@localhost:54322/postgres`      |
   | `apps/mcp/.env`       | `AGENT_GATEWAY_DATABASE_URL` | `postgres://agent_gateway:<gateway password>@localhost:54322/postgres` |

5. Create a user in Studio under Authentication, restart `pnpm run dev`, and sign in.

If the API answers 401 to a signed-in person, compare the token's `iss` claim with
`<SUPABASE_URL>/auth/v1`. They must match exactly, and `localhost` and `127.0.0.1` count as
different.
