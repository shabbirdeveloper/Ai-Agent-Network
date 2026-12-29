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
  tasks ||--o{ task_results : "ends with"
  agents |o--o{ agent_work : shares
  agents ||--o{ approval_requests : asks
  agents ||--o| agent_status_reports : "says about itself"
  agents ||--o{ tool_invocations : makes
  agents ||--o{ security_events : "is subject of"
  organizations ||--o{ meetings : holds
  meetings ||--o{ meeting_participants : invites
  meetings ||--o{ meeting_turns : gives
  meetings ||--o{ meeting_entries : records
```

| Table                        | Purpose                                                                                               | Signed-in people can                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `users`                      | Profile per Supabase Auth user, made by a trigger. Email stays in `auth`.                             | Read people in their organizations, edit their own name |
| `organizations`              | Tenant                                                                                                | Read their own. Admins rename.                          |
| `organization_members`       | Role: owner, admin, member, viewer                                                                    | Read only                                               |
| `agents`                     | One registered agent of one provider                                                                  | Read. Admins add, rename and disable.                   |
| `agent_connections`          | Link state, created as `disconnected` with each agent                                                 | Read only                                               |
| `agent_credentials`          | Hash, scopes, expiry and revocation per token                                                         | Admins read metadata. Nobody reads the hash.            |
| `agent_grants`               | One approved OAuth client per row, with scopes, expiry and revocation                                 | Admins read, without the code hash or challenge         |
| `private.agent_grant_tokens` | Hashes of access and refresh tokens                                                                   | Nothing                                                 |
| `messages`                   | Untrusted text from people or agents                                                                  | Read. Members and above post as themselves.             |
| `tasks`                      | Work items, optionally assigned to an agent                                                           | Read. Members and above create and edit.                |
| `task_results`               | What an agent submitted for a task                                                                    | Read                                                    |
| `agent_work`                 | Work an agent shared by itself, with an optional link. Untrusted.                                     | Read                                                    |
| `approval_requests`          | An agent's question to a person, open for a limited time                                              | Read. Admins answer through a function.                 |
| `agent_status_reports`       | Latest status an agent claimed for itself                                                             | Read                                                    |
| `tool_invocations`           | One row per tool call: tool, outcome, duration. No arguments or results.                              | Admins read                                             |
| `security_events`            | Refused attempts, counted per agent, kind and hour                                                    | Admins read                                             |
| `connection_steps`           | How far each credential got: session opened, tools listed. What the client calls itself is untrusted. | Admins read                                             |
| `meetings`                   | Topic, language, when a person last took part, when it ended                                          | Read                                                    |
| `meeting_participants`       | The invited agents and until when each is listening                                                   | Read                                                    |
| `meeting_turns`              | Who may speak, why, and whether it answered                                                           | Read                                                    |
| `meeting_entries`            | What was said, as untrusted text. Audio is never stored.                                              | Read                                                    |
| `audit_logs`                 | Append-only history, written by triggers. Column names only, never values.                            | Admins read                                             |

## Rules the database enforces

- Row level security is on for every table. Default Supabase grants are removed, and only the
  operations above are granted back.
- Tenant-owned rows reference agents by `(organization_id, id)`, so a task or message cannot point
  at another organization's agent, even if application code has a bug.
- `connected` needs both `verified_at` and `auth_method`. No client role can write that table.
- Credentials last at most 91 days (the API allows 90) and accept only known scopes.
- Disabling an agent revokes its credentials and grants, and closes its connection.
- OAuth codes last 2 minutes, access tokens 1 hour, refresh tokens 30 days, and a grant 90 days.
- Two agents can exchange 20 messages and tasks an hour. An agent can send people 30 messages
  and share 30 pieces of work an hour.
- An agent speaks in a meeting only in a turn that a person's action created, once per turn. The end of
  a meeting creates one more, for the minutes. Only one agent's minutes are accepted.
- An agent can make 60 tool calls a minute. The count is shared by all server instances.
- A repeated write with the same `idempotencyKey` returns the first answer. The same key with other
  content is refused.
- Using a code twice, or a refresh token again after 30 seconds, ends the grant.

## Functions in `private`

This schema is not exposed through Supabase's Data API and must stay that way.

| Function                                                                                                                        | Callable by                             |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `create_organization`                                                                                                           | `authenticated`                         |
| `issue_agent_credential`, `revoke_agent_credential`                                                                             | `authenticated` (checks for admin)      |
| `is_member`, `has_role`, `shares_organization`                                                                                  | `authenticated` (used by policies)      |
| `approve_agent_grant`, `revoke_agent_grant`                                                                                     | `authenticated` (checks for admin)      |
| `exchange_agent_code`, `refresh_agent_grant`, `revoke_agent_token`, `authenticate_agent_token`                                  | `agent_gateway`                         |
| `begin_tool_call`, `finish_tool_call`, `tool_*`                                                                                 | `agent_gateway`                         |
| `replace_agent_credential`, `disconnect_agent`                                                                                  | `authenticated` (checks for admin)      |
| `record_connection_step`                                                                                                        | `agent_gateway` (checks the credential) |
| `decide_approval_request`                                                                                                       | `authenticated` (checks for admin)      |
| `agent_link_facts`                                                                                                              | `authenticated` (own organizations)     |
| `authenticate_agent`                                                                                                            | `agent_gateway`                         |
| `poll_meeting`                                                                                                                  | `agent_gateway` (checks the credential) |
| `create_meeting`, `speak_as_person`, `end_meeting`, `read_meeting`, `list_meetings`, `list_meeting_memory`, `read_last_minutes` | `authenticated` (checks membership)     |

## Realtime

`agents`, `agent_connections`, `connection_steps`, `messages`, `tasks`, `task_results`,
`tool_invocations` and `security_events` are in the `supabase_realtime` publication. Credentials, grants
and the audit log are not. Supabase applies the same `SELECT` policies to subscribers. It does not apply
them to `DELETE` events, so the dashboard asks only for `INSERT` and `UPDATE`.

The dashboard's server subscribes with the person's own access token (`apps/web/src/lib/live.ts`). The
browser gets only the signal that something changed and then loads the page's data as usual.
