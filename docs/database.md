# Database schema

Source of truth: [`supabase/migrations`](../supabase/migrations).

```mermaid
erDiagram
  users ||--o{ organization_members : joins
  organizations ||--o{ organization_members : has
  organizations ||--o{ agents : owns
  agents ||--|| agent_connections : has
  agents ||--o{ agent_credentials : holds
  agents ||--o{ agent_grants : "is connected by"
  agent_grants ||--o{ agent_grant_tokens : issues
  organizations ||--o{ messages : contains
  organizations ||--o{ tasks : contains
  agents |o--o{ messages : "sends or receives"
  agents |o--o{ tasks : "is assigned"
```

| Table                        | Purpose                                                                    | Signed-in people can                                    |
| ---------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| `users`                      | Profile per Supabase Auth user, made by a trigger. Email stays in `auth`.  | Read people in their organizations, edit their own name |
| `organizations`              | Tenant                                                                     | Read their own. Admins rename.                          |
| `organization_members`       | Role: owner, admin, member, viewer                                         | Read only                                               |
| `agents`                     | One registered agent of one provider                                       | Read. Admins add, rename and disable.                   |
| `agent_connections`          | Link state, created as `disconnected` with each agent                      | Read only                                               |
| `agent_credentials`          | Hash, scopes, expiry and revocation per token                              | Admins read metadata. Nobody reads the hash.            |
| `agent_grants`               | One approved OAuth client per row, with scopes, expiry and revocation      | Admins read, without the code hash or challenge         |
| `private.agent_grant_tokens` | Hashes of access and refresh tokens                                        | Nothing                                                 |
| `messages`                   | Untrusted text from people or agents                                       | Read. Members and above post as themselves.             |
| `tasks`                      | Work items, optionally assigned to an agent                                | Read. Members and above create and edit.                |
| `audit_logs`                 | Append-only history, written by triggers. Column names only, never values. | Admins read                                             |

## Rules the database enforces

- Row level security is on for every table. Default Supabase grants are removed, and only the
  operations above are granted back.
- Tenant-owned rows reference agents by `(organization_id, id)`, so a task or message cannot point
  at another organization's agent, even if application code has a bug.
- `connected` needs both `verified_at` and `auth_method`. No client role can write that table.
- Credentials last at most 91 days (the API allows 90) and accept only known scopes.
- Disabling an agent revokes its credentials and grants, and closes its connection.
- OAuth codes last 2 minutes, access tokens 1 hour, refresh tokens 30 days, and a grant 90 days.
- Using a code twice, or a refresh token again after 30 seconds, ends the grant.

## Functions in `private`

This schema is not exposed through Supabase's Data API and must stay that way.

| Function                                                                                       | Callable by                        |
| ---------------------------------------------------------------------------------------------- | ---------------------------------- |
| `create_organization`                                                                          | `authenticated`                    |
| `issue_agent_credential`, `revoke_agent_credential`                                            | `authenticated` (checks for admin) |
| `is_member`, `has_role`, `shares_organization`                                                 | `authenticated` (used by policies) |
| `approve_agent_grant`, `revoke_agent_grant`                                                    | `authenticated` (checks for admin) |
| `exchange_agent_code`, `refresh_agent_grant`, `revoke_agent_token`, `authenticate_agent_token` | `agent_gateway`                    |
| `authenticate_agent`                                                                           | `agent_gateway`                    |

## Realtime

`messages`, `tasks` and `agent_connections` are in the `supabase_realtime` publication. Supabase
applies the same `SELECT` policies to subscribers. No screen subscribes yet.
