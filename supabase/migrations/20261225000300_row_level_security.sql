-- Supabase grants broad table access to anon and authenticated by default. Remove all of it, then
-- grant back only the exact operations and columns that a policy below also allows.

alter table public.users enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.agents enable row level security;
alter table public.agent_connections enable row level security;
alter table public.agent_credentials enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
alter table public.audit_logs enable row level security;

revoke all on
  public.users, public.organizations, public.organization_members, public.agents,
  public.agent_connections, public.agent_credentials, public.messages, public.tasks,
  public.audit_logs
from public, anon, authenticated;
revoke all on sequence public.audit_logs_id_seq from public, anon, authenticated;

-- users
grant select on public.users to authenticated;
grant update (display_name) on public.users to authenticated;
create policy users_select on public.users for select to authenticated
  using (id = (select auth.uid()) or private.shares_organization(id));
create policy users_update_self on public.users for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- organizations: creation goes through private.create_organization, deletion is not offered.
grant select on public.organizations to authenticated;
grant update (name) on public.organizations to authenticated;
create policy organizations_select on public.organizations for select to authenticated
  using (private.is_member(id));
create policy organizations_update on public.organizations for update to authenticated
  using (private.has_role(id, array['owner', 'admin']::public.organization_role[]))
  with check (private.has_role(id, array['owner', 'admin']::public.organization_role[]));

-- organization_members: read-only for clients until an invitation flow exists.
grant select on public.organization_members to authenticated;
create policy organization_members_select on public.organization_members for select to authenticated
  using (private.is_member(organization_id));

-- agents
grant select on public.agents to authenticated;
grant insert (organization_id, provider, display_name, created_by) on public.agents to authenticated;
grant update (display_name, status) on public.agents to authenticated;
create policy agents_select on public.agents for select to authenticated
  using (private.is_member(organization_id));
create policy agents_insert on public.agents for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.has_role(organization_id, array['owner', 'admin']::public.organization_role[])
  );
create policy agents_update on public.agents for update to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]))
  with check (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]));

-- agent_connections: clients read the state but can never set it.
grant select on public.agent_connections to authenticated;
create policy agent_connections_select on public.agent_connections for select to authenticated
  using (private.is_member(organization_id));

-- agent_credentials: metadata only, for admins. secret_hash is deliberately not granted.
grant select (
  id, organization_id, agent_id, name, key_id, scopes, expires_at, last_used_at, revoked_at,
  created_by, created_at
) on public.agent_credentials to authenticated;
create policy agent_credentials_select on public.agent_credentials for select to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]));

-- messages: people post as themselves. Nobody can post as an agent or edit history.
grant select on public.messages to authenticated;
grant insert (organization_id, sender_type, sender_user_id, recipient_agent_id, body)
  on public.messages to authenticated;
create policy messages_select on public.messages for select to authenticated
  using (private.is_member(organization_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (
    sender_type = 'user'
    and sender_user_id = (select auth.uid())
    and private.has_role(organization_id, array['owner', 'admin', 'member']::public.organization_role[])
  );

-- tasks
grant select on public.tasks to authenticated;
grant insert (organization_id, title, description, assigned_agent_id, created_by, due_at)
  on public.tasks to authenticated;
grant update (title, description, status, assigned_agent_id, due_at) on public.tasks to authenticated;
create policy tasks_select on public.tasks for select to authenticated
  using (private.is_member(organization_id));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.has_role(organization_id, array['owner', 'admin', 'member']::public.organization_role[])
  );
create policy tasks_update on public.tasks for update to authenticated
  using (private.has_role(organization_id, array['owner', 'admin', 'member']::public.organization_role[]))
  with check (private.has_role(organization_id, array['owner', 'admin', 'member']::public.organization_role[]));

-- audit_logs: admins read, nobody writes directly.
grant select on public.audit_logs to authenticated;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]));
