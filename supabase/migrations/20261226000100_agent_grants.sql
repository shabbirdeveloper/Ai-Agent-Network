-- OAuth connections for agents.
--
-- An owner or admin approves a client for one agent, which creates a grant with a short-lived code.
-- The client exchanges the code for tokens. Tokens are opaque and only their hashes are stored, so
-- ending a grant takes effect on the next request.
--
-- Every function below that changes a grant locks the agent row first. That gives one lock order
-- and stops a request in flight from marking a link as connected after it was revoked.

create table public.agent_grants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agent_id uuid not null,
  client_id text not null check (char_length(client_id) between 1 and 2048),
  client_name text not null check (char_length(client_name) between 1 and 80),
  redirect_uri text not null check (char_length(redirect_uri) between 1 and 512),
  provider_confirmed boolean not null default false,
  scopes text[] not null,
  resource text not null check (char_length(resource) between 1 and 512),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  code_expires_at timestamptz not null,
  activated_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz not null,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade,
  constraint agent_grants_scopes_known
    check (cardinality(scopes) > 0 and scopes <@ array['mcp:connect', 'mcp:ping']),
  constraint agent_grants_max_lifetime
    check (expires_at > created_at and expires_at <= created_at + interval '91 days')
);
comment on table public.agent_grants is
  'One approval of one OAuth client for one agent. An agent has at most one active grant.';
comment on column public.agent_grants.client_name is
  'Untrusted text supplied by the client. Render as plain text.';
comment on column public.agent_grants.provider_confirmed is
  'True when the code went to an address that the agent''s provider documents as its own.';
create index agent_grants_agent_idx on public.agent_grants (organization_id, agent_id);

create type private.grant_token_kind as enum ('access', 'refresh');

create table private.agent_grant_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  grant_id uuid not null references public.agent_grants (id) on delete cascade,
  kind private.grant_token_kind not null,
  scopes text[] not null,
  expires_at timestamptz not null,
  -- Set when a refresh token is exchanged. A later use means that the token was copied.
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index agent_grant_tokens_grant_idx on private.agent_grant_tokens (grant_id);
alter table private.agent_grant_tokens enable row level security;
revoke all on private.agent_grant_tokens from public, anon, authenticated;

alter table public.agent_connections
  add column client_name text check (char_length(client_name) between 1 and 80),
  add column provider_confirmed boolean not null default false,
  add column valid_until timestamptz;
comment on column public.agent_connections.valid_until is
  'When the link lapses unless the client renews it. Null for links that do not lapse.';

alter table public.agent_grants enable row level security;
revoke all on public.agent_grants from public, anon, authenticated;
-- The code hash and challenge are deliberately not granted.
grant select (
  id, organization_id, agent_id, client_id, client_name, redirect_uri, provider_confirmed, scopes,
  activated_at, last_used_at, revoked_at, expires_at, created_by, created_at
) on public.agent_grants to authenticated;
create policy agent_grants_select on public.agent_grants for select to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]));

-- As before, and also ignores valid_until, which moves each time a client renews its tokens.
create or replace function private.write_audit_log()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  record_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  record_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  record_any jsonb := case when tg_op = 'DELETE' then record_old else record_new end;
  changed text[];
  actor uuid := (select auth.uid());
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(n.key order by n.key), '{}') into changed
    from jsonb_each(record_new) n
    where n.value is distinct from record_old -> n.key
      and n.key not in ('updated_at', 'last_used_at', 'valid_until');
    -- Routine bookkeeping, such as last_used_at, is not worth an audit entry.
    if cardinality(changed) = 0 then
      return null;
    end if;
  end if;

  insert into public.audit_logs
    (organization_id, actor_type, actor_id, action, target_table, target_id, changed_columns)
  values (
    coalesce(record_any ->> 'organization_id', record_any ->> 'id')::uuid,
    case when actor is null then 'system' else 'user' end::public.audit_actor,
    actor,
    lower(tg_op),
    tg_table_name,
    coalesce(record_any ->> 'id', record_any ->> 'user_id')::uuid,
    coalesce(changed, '{}')
  );
  return null;
end;
$$;

create trigger agent_grants_audit after insert or update or delete on public.agent_grants
  for each row execute function private.write_audit_log();

-- Internal. Ends every live grant of an agent, optionally keeping one. The caller holds the agent.
create function private.end_agent_grants(target_agent uuid, except_grant uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.agent_grant_tokens t
  using public.agent_grants g
  where g.id = t.grant_id and g.agent_id = target_agent and g.id is distinct from except_grant;
  update public.agent_grants set revoked_at = now()
  where agent_id = target_agent and revoked_at is null and id is distinct from except_grant;
end;
$$;

-- Internal. Ends one grant, and closes the agent's link if that grant was carrying it.
create function private.end_agent_grant(target_grant uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ended public.agent_grants;
begin
  update public.agent_grants set revoked_at = now()
  where id = target_grant and revoked_at is null
  returning * into ended;
  if not found then
    return;
  end if;
  delete from private.agent_grant_tokens where grant_id = target_grant;
  if ended.activated_at is not null then
    update public.agent_connections
    set status = 'revoked', verified_at = null, client_name = null, provider_confirmed = false,
        valid_until = null
    where agent_id = ended.agent_id and auth_method = 'oauth';
  end if;
end;
$$;

-- Internal. Stores a new token pair and returns what the token response needs.
create function private.store_grant_tokens(
  target_grant public.agent_grants, access_hash text, refresh_hash text, access_scopes text[]
)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  access_until timestamptz := least(now() + interval '1 hour', target_grant.expires_at);
  refresh_until timestamptz := least(now() + interval '30 days', target_grant.expires_at);
begin
  delete from private.agent_grant_tokens
  where grant_id = target_grant.id and expires_at <= now();
  insert into private.agent_grant_tokens (token_hash, grant_id, kind, scopes, expires_at)
  values
    (access_hash, target_grant.id, 'access', access_scopes, access_until),
    (refresh_hash, target_grant.id, 'refresh', target_grant.scopes, refresh_until);
  update public.agent_connections set valid_until = refresh_until
  where agent_id = target_grant.agent_id;
  return access_until;
end;
$$;

create or replace function private.disconnect_disabled_agent()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.agent_credentials set revoked_at = now()
  where agent_id = new.id and revoked_at is null;
  perform private.end_agent_grants(new.id);
  update public.agent_connections
  set status = 'revoked', verified_at = null, client_name = null, provider_confirmed = false,
      valid_until = null
  where agent_id = new.id;
  return new;
end;
$$;

create function private.approve_agent_grant(
  target_organization uuid,
  target_agent uuid,
  grant_client_id text,
  grant_client_name text,
  grant_redirect_uri text,
  grant_provider_confirmed boolean,
  grant_scopes text[],
  grant_resource text,
  grant_code_hash text,
  grant_code_challenge text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  grant_id uuid;
begin
  if not private.has_role(target_organization, array['owner', 'admin']::public.organization_role[]) then
    raise exception 'not allowed to connect agents' using errcode = '42501';
  end if;
  perform 1 from public.agents a
  where a.id = target_agent and a.organization_id = target_organization and a.status = 'active'
  for no key update;
  if not found then
    raise exception 'active agent not found' using errcode = 'P0002';
  end if;
  -- Approvals whose code was never exchanged.
  delete from public.agent_grants
  where agent_id = target_agent and activated_at is null and code_expires_at <= now();
  insert into public.agent_grants
    (organization_id, agent_id, client_id, client_name, redirect_uri, provider_confirmed, scopes,
     resource, code_hash, code_challenge, code_expires_at, expires_at, created_by)
  values
    (target_organization, target_agent, grant_client_id, grant_client_name, grant_redirect_uri,
     grant_provider_confirmed, grant_scopes, grant_resource, grant_code_hash, grant_code_challenge,
     now() + interval '2 minutes', now() + interval '90 days', (select auth.uid()))
  returning id into grant_id;
  return grant_id;
end;
$$;

-- Returns false when the grant does not exist for that agent and organization.
create function private.revoke_agent_grant(target_organization uuid, target_agent uuid, target_grant uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role(target_organization, array['owner', 'admin']::public.organization_role[]) then
    raise exception 'not allowed to disconnect agents' using errcode = '42501';
  end if;
  perform 1 from public.agents a
  where a.id = target_agent and a.organization_id = target_organization
  for no key update;
  perform 1 from public.agent_grants g
  where g.id = target_grant and g.agent_id = target_agent and g.organization_id = target_organization;
  if not found then
    return false;
  end if;
  perform private.end_agent_grant(target_grant);
  return true;
end;
$$;

-- The functions below run without a user. They return no row for anything that is not acceptable,
-- instead of raising, because raising would roll back the revocation that a replay triggers.

create function private.exchange_agent_code(
  presented_code_hash text,
  presented_client_id text,
  presented_redirect_uri text,
  presented_challenge text,
  presented_resource text,
  access_hash text,
  refresh_hash text
)
returns table (scopes text[], expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  found_agent uuid;
  agent_active boolean;
  code_grant public.agent_grants;
begin
  select g.agent_id into found_agent from public.agent_grants g
  where g.code_hash = presented_code_hash;
  if not found then
    return;
  end if;
  select a.status = 'active' into agent_active from public.agents a
  where a.id = found_agent for no key update;
  select g.* into code_grant from public.agent_grants g
  where g.code_hash = presented_code_hash for update;
  if not found or code_grant.client_id <> presented_client_id then
    return;
  end if;
  if code_grant.activated_at is not null then
    -- A code works once. A second use means that someone else has seen it.
    perform private.end_agent_grant(code_grant.id);
    return;
  end if;
  if not agent_active
    or code_grant.revoked_at is not null
    or code_grant.code_expires_at <= now()
    or code_grant.redirect_uri <> presented_redirect_uri
    or code_grant.code_challenge <> presented_challenge
    or code_grant.resource <> presented_resource
  then
    return;
  end if;

  perform private.end_agent_grants(code_grant.agent_id, code_grant.id);
  update public.agent_grants set activated_at = now() where id = code_grant.id;
  -- Pending until the client uses the token on the MCP endpoint. See authenticate_agent_token.
  update public.agent_connections
  set status = 'pending', auth_method = 'oauth', verified_at = null,
      client_name = code_grant.client_name, provider_confirmed = code_grant.provider_confirmed
  where agent_id = code_grant.agent_id;
  return query select code_grant.scopes,
    private.store_grant_tokens(code_grant, access_hash, refresh_hash, code_grant.scopes);
end;
$$;

-- requested_scopes is null when the client asks for no change. A row with null scopes means that
-- the client asked for more than was approved.
create function private.refresh_agent_grant(
  presented_refresh_hash text,
  presented_client_id text,
  presented_resource text,
  requested_scopes text[],
  access_hash text,
  refresh_hash text
)
returns table (scopes text[], expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  found_agent uuid;
  agent_active boolean;
  presented private.agent_grant_tokens;
  live_grant public.agent_grants;
  access_scopes text[];
begin
  select g.agent_id into found_agent
  from private.agent_grant_tokens t join public.agent_grants g on g.id = t.grant_id
  where t.token_hash = presented_refresh_hash and t.kind = 'refresh';
  if not found then
    return;
  end if;
  select a.status = 'active' into agent_active from public.agents a
  where a.id = found_agent for no key update;
  select t.* into presented from private.agent_grant_tokens t
  where t.token_hash = presented_refresh_hash;
  if not found then
    return;
  end if;
  select g.* into live_grant from public.agent_grants g where g.id = presented.grant_id;
  if not agent_active
    or live_grant.revoked_at is not null
    or live_grant.expires_at <= now()
    or presented.expires_at <= now()
    or live_grant.client_id <> presented_client_id
    or live_grant.resource <> presented_resource
  then
    return;
  end if;
  -- A short allowance covers a client that repeats a request because the answer was lost.
  if presented.used_at < now() - interval '30 seconds' then
    perform private.end_agent_grant(live_grant.id);
    return;
  end if;
  access_scopes := coalesce(requested_scopes, live_grant.scopes);
  if cardinality(access_scopes) = 0 or not access_scopes <@ live_grant.scopes then
    return query select null::text[], null::timestamptz;
    return;
  end if;

  update private.agent_grant_tokens set used_at = coalesce(used_at, now())
  where token_hash = presented_refresh_hash;
  return query select access_scopes,
    private.store_grant_tokens(live_grant, access_hash, refresh_hash, access_scopes);
end;
$$;

-- Token revocation by the client itself (RFC 7009). Either token ends the whole grant.
create function private.revoke_agent_token(presented_hash text, presented_client_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  found_agent uuid;
  found_grant uuid;
begin
  select g.agent_id, g.id into found_agent, found_grant
  from private.agent_grant_tokens t join public.agent_grants g on g.id = t.grant_id
  where t.token_hash = presented_hash and g.client_id = presented_client_id;
  if found then
    perform 1 from public.agents a where a.id = found_agent for no key update;
    perform private.end_agent_grant(found_grant);
  end if;
end;
$$;

create function private.authenticate_agent_token(presented_hash text, expected_resource text)
returns table (
  grant_id uuid, agent_id uuid, organization_id uuid, scopes text[], expires_at timestamptz,
  agent_name text, organization_name text
)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  caller record;
begin
  select g.id as grant_id, g.agent_id, g.organization_id, t.scopes, t.expires_at,
         a.display_name as agent_name, o.name as organization_name, g.last_used_at, c.status
  into caller
  from private.agent_grant_tokens t
  join public.agent_grants g on g.id = t.grant_id
  join public.agents a on a.id = g.agent_id and a.organization_id = g.organization_id
  join public.organizations o on o.id = g.organization_id
  join public.agent_connections c on c.agent_id = g.agent_id and c.organization_id = g.organization_id
  where t.token_hash = presented_hash
    and t.kind = 'access'
    and t.expires_at > now()
    and g.revoked_at is null
    and g.resource = expected_resource
    and a.status = 'active';
  if not found then
    return;
  end if;

  -- The first accepted request is what proves the link, so only this marks it as connected.
  if caller.status <> 'connected' and 'mcp:connect' = any (caller.scopes) then
    perform 1 from public.agents a where a.id = caller.agent_id for no key update;
    -- Checked again under the lock, in case the grant ended in the meantime.
    perform 1 from public.agent_grants g where g.id = caller.grant_id and g.revoked_at is null;
    if not found then
      return;
    end if;
    update public.agent_connections
    set status = 'connected', verified_at = now(), last_error_code = null
    where agent_id = caller.agent_id and status <> 'connected';
  end if;
  if caller.last_used_at is null or caller.last_used_at < now() - interval '1 minute' then
    update public.agent_grants set last_used_at = now() where id = caller.grant_id;
  end if;

  return query select caller.grant_id, caller.agent_id, caller.organization_id, caller.scopes,
    caller.expires_at, caller.agent_name, caller.organization_name;
end;
$$;

revoke all on all functions in schema private from public;

grant execute on function
  private.approve_agent_grant(uuid, uuid, text, text, text, boolean, text[], text, text, text),
  private.revoke_agent_grant(uuid, uuid, uuid)
to authenticated;

grant execute on function
  private.exchange_agent_code(text, text, text, text, text, text, text),
  private.refresh_agent_grant(text, text, text, text[], text, text),
  private.revoke_agent_token(text, text),
  private.authenticate_agent_token(text, text)
to agent_gateway;
