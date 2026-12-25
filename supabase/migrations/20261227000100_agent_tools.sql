-- Tools for agents: permissions, activity, security events and the data behind each tool.
--
-- One tool call is one transaction:
--   begin_tool_call   checks the credential again, its permission and the rate limit, and records
--                     the call. Everything after it works from that record.
--   tool_*            does the work. The agent and organization come from the record, so a caller
--                     can never name its own identity.
--   finish_tool_call  stores the outcome.
--
-- Refusals inside tool_* functions use SQLSTATE class AG. apps/mcp turns them into messages:
--   AG001 no such agent      AG002 no such task        AG003 task is closed
--   AG004 not the assignee   AG005 recipient is self   AG006 not the creator
--   AG007 too many approval requests are waiting

-- Existing credentials and grants keep exactly the scopes they were given.
alter table public.agent_credentials drop constraint agent_credentials_scopes_known;
alter table public.agent_credentials add constraint agent_credentials_scopes_known
  check (cardinality(scopes) > 0 and scopes <@ array[
    'mcp:connect', 'mcp:ping', 'agent:profile:read', 'status:write', 'agents:discover',
    'messages:read', 'messages:send', 'tasks:read', 'tasks:assign', 'tasks:update',
    'results:submit', 'context:read', 'approvals:request']);
alter table public.agent_grants drop constraint agent_grants_scopes_known;
alter table public.agent_grants add constraint agent_grants_scopes_known
  check (cardinality(scopes) > 0 and scopes <@ array[
    'mcp:connect', 'mcp:ping', 'agent:profile:read', 'status:write', 'agents:discover',
    'messages:read', 'messages:send', 'tasks:read', 'tasks:assign', 'tasks:update',
    'results:submit', 'context:read', 'approvals:request']);

create type public.tool_outcome as enum ('running', 'succeeded', 'failed');
create type public.reported_agent_state as enum ('idle', 'working', 'blocked');
create type public.approval_status as enum ('pending', 'approved', 'denied');
create type public.security_event_kind as enum (
  'bad_secret', 'credential_expired', 'credential_revoked', 'wrong_audience',
  'code_reuse', 'refresh_reuse', 'tool_not_permitted', 'rate_limited');

alter table public.tasks
  add constraint tasks_organization_id_id_key unique (organization_id, id),
  add column created_by_agent_id uuid,
  add constraint tasks_created_by_agent_fkey foreign key (organization_id, created_by_agent_id)
    references public.agents (organization_id, id) on delete set null (created_by_agent_id);
create index tasks_created_by_agent_idx on public.tasks (organization_id, created_by_agent_id);

create table public.task_results (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  agent_id uuid,
  body text not null check (char_length(body) between 1 and 8000),
  created_at timestamptz not null default now(),
  unique (organization_id, task_id),
  foreign key (organization_id, task_id) references public.tasks (organization_id, id) on delete cascade,
  foreign key (organization_id, agent_id)
    references public.agents (organization_id, id) on delete set null (agent_id)
);
comment on column public.task_results.body is 'Untrusted text from an agent. Render as plain text.';
create index task_results_agent_idx on public.task_results (organization_id, agent_id);

create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agent_id uuid not null,
  task_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  details text check (char_length(details) between 1 and 4000),
  status public.approval_status not null default 'pending',
  decided_by uuid references public.users (id) on delete set null,
  decided_at timestamptz,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade,
  foreign key (organization_id, task_id)
    references public.tasks (organization_id, id) on delete set null (task_id),
  constraint approval_requests_decision_is_dated check ((status = 'pending') = (decided_at is null))
);
comment on table public.approval_requests is
  'A question from an agent to its owners. A decision is only an answer; nothing runs because of it.';
create index approval_requests_organization_idx
  on public.approval_requests (organization_id, created_at desc);
create index approval_requests_agent_idx
  on public.approval_requests (organization_id, agent_id, created_at desc);
create index approval_requests_task_idx on public.approval_requests (organization_id, task_id);

create table public.agent_status_reports (
  agent_id uuid primary key,
  organization_id uuid not null,
  state public.reported_agent_state not null,
  note text check (char_length(note) between 1 and 280),
  reported_at timestamptz not null default now(),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade
);
comment on table public.agent_status_reports is
  'The latest status each agent reported about itself. A claim, not proof that it is online.';

create table public.tool_invocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agent_id uuid not null,
  -- The credential or grant that was used. No foreign key, so that history outlives it.
  credential_id uuid not null,
  auth_method public.connection_auth_method not null,
  tool text not null check (tool ~ '^[a-z_]{1,64}$'),
  outcome public.tool_outcome not null default 'running',
  error_code text check (error_code ~ '^[a-z0-9_]{1,64}$'),
  target_id uuid,
  idempotency_key text check (idempotency_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  input_hash text check (input_hash ~ '^[0-9a-f]{64}$'),
  replayed boolean not null default false,
  duration_ms integer,
  created_at timestamptz not null default now(),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade
);
comment on table public.tool_invocations is
  'One row per accepted tool call. Holds no arguments and no results.';
create index tool_invocations_agent_idx
  on public.tool_invocations (organization_id, agent_id, created_at desc, id desc);
create unique index tool_invocations_idempotency_idx
  on public.tool_invocations (agent_id, tool, idempotency_key)
  where idempotency_key is not null and not replayed and outcome = 'succeeded';

create table public.security_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agent_id uuid not null,
  kind public.security_event_kind not null,
  detail text check (char_length(detail) between 1 and 64),
  -- One row per agent, kind and hour, so that repeated failures cannot fill the table.
  hour timestamptz not null default date_trunc('hour', now()),
  occurrences integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (agent_id, kind, hour),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade
);
create index security_events_agent_idx
  on public.security_events (organization_id, agent_id, last_seen_at desc);

-- Access for people. Agents and the MCP server never read these tables directly.
alter table public.task_results enable row level security;
alter table public.approval_requests enable row level security;
alter table public.agent_status_reports enable row level security;
alter table public.tool_invocations enable row level security;
alter table public.security_events enable row level security;
revoke all on public.task_results, public.approval_requests, public.agent_status_reports,
  public.tool_invocations, public.security_events
from public, anon, authenticated;

grant select on public.task_results, public.approval_requests, public.agent_status_reports,
  public.security_events to authenticated;
grant select (
  id, organization_id, agent_id, credential_id, auth_method, tool, outcome, error_code, target_id,
  replayed, duration_ms, created_at
) on public.tool_invocations to authenticated;

create policy task_results_select on public.task_results for select to authenticated
  using (private.is_member(organization_id));
create policy approval_requests_select on public.approval_requests for select to authenticated
  using (private.is_member(organization_id));
create policy agent_status_reports_select on public.agent_status_reports for select to authenticated
  using (private.is_member(organization_id));
create policy tool_invocations_select on public.tool_invocations for select to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]));
create policy security_events_select on public.security_events for select to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]));

-- As before, and names the agent when a tool call made the change.
create or replace function private.write_audit_log()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  record_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  record_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  record_any jsonb := case when tg_op = 'DELETE' then record_old else record_new end;
  changed text[];
  person uuid := (select auth.uid());
  agent uuid := nullif(current_setting('app.agent_id', true), '')::uuid;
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
    case when person is not null then 'user' when agent is not null then 'agent' else 'system' end
      ::public.audit_actor,
    coalesce(person, agent),
    lower(tg_op),
    tg_table_name,
    coalesce(record_any ->> 'id', record_any ->> 'user_id')::uuid,
    coalesce(changed, '{}')
  );
  return null;
end;
$$;

create trigger messages_audit after insert or update or delete on public.messages
  for each row execute function private.write_audit_log();
create trigger task_results_audit after insert or update or delete on public.task_results
  for each row execute function private.write_audit_log();
create trigger approval_requests_audit after insert or update or delete on public.approval_requests
  for each row execute function private.write_audit_log();

create function private.record_security_event(
  event_organization uuid, event_agent uuid, event_kind public.security_event_kind,
  event_detail text default null
)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.security_events (organization_id, agent_id, kind, detail)
  values (event_organization, event_agent, event_kind, event_detail)
  on conflict (agent_id, kind, hour) do update
  set occurrences = public.security_events.occurrences + 1, last_seen_at = now(),
      detail = excluded.detail;
$$;

-- As before, and records failures that can be tied to an agent. Unknown keys are not recorded.
create or replace function private.authenticate_agent(presented_key_id text, presented_secret_hash text)
returns table (
  credential_id uuid, agent_id uuid, organization_id uuid, scopes text[], expires_at timestamptz
)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  known public.agent_credentials;
begin
  select c.* into known from public.agent_credentials c where c.key_id = presented_key_id;
  if not found then
    return;
  end if;
  if known.secret_hash <> presented_secret_hash then
    perform private.record_security_event(known.organization_id, known.agent_id, 'bad_secret');
    return;
  end if;
  if known.revoked_at is not null then
    perform private.record_security_event(known.organization_id, known.agent_id, 'credential_revoked');
    return;
  end if;
  if known.expires_at <= now() then
    perform private.record_security_event(known.organization_id, known.agent_id, 'credential_expired');
    return;
  end if;
  perform 1 from public.agents a
  where a.id = known.agent_id and a.organization_id = known.organization_id and a.status = 'active';
  if not found then
    return;
  end if;
  -- Written at most once a minute so that busy agents do not cause constant row churn, except
  -- after a failure, so that a recovered agent does not keep looking broken.
  update public.agent_credentials c set last_used_at = now()
  where c.id = known.id
    and (c.last_used_at is null or c.last_used_at < now() - interval '1 minute'
      or exists (select 1 from public.security_events e
                 where e.agent_id = c.agent_id and e.last_seen_at >= c.last_used_at));
  return query select known.id, known.agent_id, known.organization_id, known.scopes, known.expires_at;
end;
$$;

create or replace function private.authenticate_agent_token(presented_hash text, expected_resource text)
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
  select g.id as grant_id, g.agent_id, g.organization_id, t.scopes, t.expires_at, g.resource,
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
    and a.status = 'active';
  -- An expired access token is not a failure worth recording: clients refresh it every hour.
  if not found then
    return;
  end if;
  if caller.resource <> expected_resource then
    perform private.record_security_event(caller.organization_id, caller.agent_id, 'wrong_audience');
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
  if caller.last_used_at is null or caller.last_used_at < now() - interval '1 minute'
    or exists (select 1 from public.security_events e
               where e.agent_id = caller.agent_id and e.last_seen_at >= caller.last_used_at)
  then
    update public.agent_grants set last_used_at = now() where id = caller.grant_id;
  end if;

  return query select caller.grant_id, caller.agent_id, caller.organization_id, caller.scopes,
    caller.expires_at, caller.agent_name, caller.organization_name;
end;
$$;

-- A stolen code or refresh token ends the grant. This leaves a visible reason next to it.
create function private.note_token_reuse(target_grant uuid, event_kind public.security_event_kind)
returns void
language sql security definer set search_path = ''
as $$
  select private.record_security_event(g.organization_id, g.agent_id, event_kind)
  from public.agent_grants g where g.id = target_grant;
$$;

create or replace function private.exchange_agent_code(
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
    perform private.note_token_reuse(code_grant.id, 'code_reuse');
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

create or replace function private.refresh_agent_grant(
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
    perform private.note_token_reuse(live_grant.id, 'refresh_reuse');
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

-- The permission each tool needs. A tool that is not listed here cannot run.
create function private.tool_scope(tool_name text)
returns text
language sql immutable set search_path = ''
as $$
  select case tool_name
    when 'ping' then 'mcp:ping'
    when 'get_agent_profile' then 'agent:profile:read'
    when 'report_status' then 'status:write'
    when 'list_agents' then 'agents:discover'
    when 'send_message' then 'messages:send'
    when 'read_messages' then 'messages:read'
    when 'get_tasks' then 'tasks:read'
    when 'assign_task' then 'tasks:assign'
    when 'update_task_status' then 'tasks:update'
    when 'submit_result' then 'results:submit'
    when 'get_context' then 'context:read'
    when 'request_approval' then 'approvals:request'
  end;
$$;

-- presented_key_id is null for OAuth access tokens. Returns one row. Without an invocation_id the
-- call was refused and nothing may run.
create function private.begin_tool_call(
  presented_key_id text,
  presented_hash text,
  expected_resource text,
  tool_name text,
  max_per_minute integer,
  call_key text,
  call_input_hash text
)
returns table (status text, invocation_id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  caller record;
  earlier public.tool_invocations;
  created uuid;
begin
  if presented_key_id is not null then
    select c.id, 'token'::public.connection_auth_method as method, c.agent_id, c.organization_id, c.scopes
    into caller
    from public.agent_credentials c
    join public.agents a on a.id = c.agent_id and a.organization_id = c.organization_id
    where c.key_id = presented_key_id and c.secret_hash = presented_hash
      and c.revoked_at is null and c.expires_at > now() and a.status = 'active';
  else
    -- The grant is checked as well as the token, so the narrower of the two applies.
    select g.id, 'oauth'::public.connection_auth_method as method, g.agent_id, g.organization_id,
           array(select unnest(t.scopes) intersect select unnest(g.scopes)) as scopes
    into caller
    from private.agent_grant_tokens t
    join public.agent_grants g on g.id = t.grant_id
    join public.agents a on a.id = g.agent_id and a.organization_id = g.organization_id
    where t.token_hash = presented_hash and t.kind = 'access' and t.expires_at > now()
      and g.revoked_at is null and g.resource = expected_resource and a.status = 'active';
  end if;
  if not found then
    return query select 'unauthorized', null::uuid;
    return;
  end if;

  if not coalesce(
    'mcp:connect' = any (caller.scopes) and private.tool_scope(tool_name) = any (caller.scopes), false)
  then
    perform private.record_security_event(
      caller.organization_id, caller.agent_id, 'tool_not_permitted', left(tool_name, 64));
    return query select 'forbidden', null::uuid;
    return;
  end if;

  if (select count(*) from public.tool_invocations i
      where i.organization_id = caller.organization_id and i.agent_id = caller.agent_id
        and i.created_at > now() - interval '1 minute') >= max_per_minute
  then
    perform private.record_security_event(
      caller.organization_id, caller.agent_id, 'rate_limited', left(tool_name, 64));
    return query select 'rate_limited', null::uuid;
    return;
  end if;

  if call_key is not null then
    -- Two copies of one call wait for each other, so the second one sees the first one's result.
    perform pg_advisory_xact_lock(
      hashtextextended(caller.agent_id::text || ':' || tool_name || ':' || call_key, 0));
    select i.* into earlier from public.tool_invocations i
    where i.agent_id = caller.agent_id and i.tool = tool_name and i.idempotency_key = call_key
      and i.outcome = 'succeeded' and not i.replayed;
  end if;

  insert into public.tool_invocations
    (organization_id, agent_id, credential_id, auth_method, tool, idempotency_key, input_hash,
     replayed, target_id)
  values
    (caller.organization_id, caller.agent_id, caller.id, caller.method, tool_name, call_key,
     call_input_hash, earlier.id is not null, earlier.target_id)
  returning id into created;
  -- Read by write_audit_log. Local to this transaction.
  perform set_config('app.agent_id', caller.agent_id::text, true);
  return query select
    case when earlier.id is not null and earlier.input_hash is distinct from call_input_hash
      then 'key_reused' else 'started' end,
    created;
end;
$$;

create function private.finish_tool_call(target_invocation uuid, call_error text)
returns void
language sql security definer set search_path = ''
as $$
  update public.tool_invocations
  set outcome = case when call_error is null then 'succeeded' else 'failed' end::public.tool_outcome,
      error_code = call_error,
      duration_ms = extract(epoch from clock_timestamp() - created_at) * 1000
  where id = target_invocation and outcome = 'running' and created_at = now();
$$;

-- Internal. Every tool function starts here. A record works only for its own tool, only while it
-- runs, and only in the transaction that created it.
create function private.tool_caller(target_invocation uuid, tool_name text)
returns public.tool_invocations
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations;
begin
  select i.* into call from public.tool_invocations i
  where i.id = target_invocation and i.tool = tool_name and i.outcome = 'running'
    and i.created_at = now();
  if not found then
    raise exception 'no such tool call is running' using errcode = '42501';
  end if;
  return call;
end;
$$;

create function private.set_tool_target(target_invocation uuid, target uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.tool_invocations set target_id = target where id = target_invocation;
$$;

create function private.require_active_agent(target_organization uuid, target_agent uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.agents a
  where a.id = target_agent and a.organization_id = target_organization and a.status = 'active'
  for key share;
  if not found then
    raise exception 'active agent not found' using errcode = 'AG001';
  end if;
end;
$$;

create function private.task_json(t public.tasks)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'title', t.title, 'description', t.description, 'status', t.status,
    'assignedAgentId', t.assigned_agent_id, 'createdByAgentId', t.created_by_agent_id,
    'dueAt', t.due_at, 'createdAt', t.created_at, 'updatedAt', t.updated_at);
$$;

create function private.approval_json(r public.approval_requests)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'title', r.title, 'taskId', r.task_id,
    'status', case when r.status = 'pending' and r.expires_at <= now() then 'expired'
                   else r.status::text end,
    'createdAt', r.created_at, 'expiresAt', r.expires_at, 'decidedAt', r.decided_at);
$$;

create function private.status_report_json(target_agent uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('state', s.state, 'note', s.note, 'reportedAt', s.reported_at)
  from public.agent_status_reports s where s.agent_id = target_agent;
$$;

create function private.tool_get_agent_profile(call_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'get_agent_profile');
begin
  return (
    select jsonb_build_object(
      'agent', jsonb_build_object('id', a.id, 'name', a.display_name, 'provider', a.provider),
      'organization', jsonb_build_object('id', o.id, 'name', o.name),
      'reportedStatus', private.status_report_json(a.id))
    from public.agents a join public.organizations o on o.id = a.organization_id
    where a.id = call.agent_id and a.organization_id = call.organization_id);
end;
$$;

create function private.tool_report_status(call_id uuid, new_state text, new_note text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'report_status');
begin
  insert into public.agent_status_reports (agent_id, organization_id, state, note)
  values (call.agent_id, call.organization_id, new_state::public.reported_agent_state, new_note)
  on conflict (agent_id) do update
  set state = excluded.state, note = excluded.note, reported_at = now();
  return private.status_report_json(call.agent_id);
end;
$$;

-- Lists return one row more than asked for, which tells the caller that there is another page.
create function private.tool_list_agents(
  call_id uuid, page_size integer, after_at timestamptz, after_id uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'list_agents');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.display_name, 'provider', a.provider, 'isYou', a.id = call.agent_id,
      'reportedStatus', private.status_report_json(a.id),
      'lastActiveAt', (
        select i.created_at from public.tool_invocations i
        where i.organization_id = a.organization_id and i.agent_id = a.id and i.outcome = 'succeeded'
        order by i.created_at desc limit 1),
      'createdAt', a.created_at) order by a.created_at, a.id)
    from (
      select * from public.agents g
      where g.organization_id = call.organization_id and g.status = 'active'
        and (after_at is null or (g.created_at, g.id) > (after_at, after_id))
      order by g.created_at, g.id limit least(page_size, 100) + 1
    ) a), '[]'::jsonb);
end;
$$;

create function private.tool_send_message(call_id uuid, recipient uuid, message_body text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'send_message');
  sent uuid := call.target_id;
begin
  if not call.replayed then
    if recipient = call.agent_id then
      raise exception 'recipient is the sender' using errcode = 'AG005';
    end if;
    perform private.require_active_agent(call.organization_id, recipient);
    insert into public.messages (organization_id, sender_type, sender_agent_id, recipient_agent_id, body)
    values (call.organization_id, 'agent', call.agent_id, recipient, message_body)
    returning id into sent;
    perform private.set_tool_target(call.id, sent);
  end if;
  return (
    select jsonb_build_object('id', m.id, 'recipientAgentId', m.recipient_agent_id, 'sentAt', m.created_at)
    from public.messages m where m.id = sent and m.organization_id = call.organization_id);
end;
$$;

create function private.tool_read_messages(
  call_id uuid, page_size integer, before_at timestamptz, before_id uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'read_messages');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'senderType', m.sender_type, 'senderAgentId', m.sender_agent_id,
      'senderName', a.display_name, 'body', m.body, 'createdAt', m.created_at)
      order by m.created_at desc, m.id desc)
    from (
      select * from public.messages x
      where x.organization_id = call.organization_id and x.recipient_agent_id = call.agent_id
        and (before_at is null or (x.created_at, x.id) < (before_at, before_id))
      order by x.created_at desc, x.id desc limit least(page_size, 100) + 1
    ) m
    left join public.agents a on a.id = m.sender_agent_id and a.organization_id = m.organization_id),
    '[]'::jsonb);
end;
$$;

create function private.tool_get_tasks(
  call_id uuid, only_status text, page_size integer, before_at timestamptz, before_id uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'get_tasks');
begin
  return coalesce((
    select jsonb_agg(private.task_json(t) order by t.created_at desc, t.id desc)
    from (
      select * from public.tasks x
      where x.organization_id = call.organization_id
        and call.agent_id in (x.assigned_agent_id, x.created_by_agent_id)
        and (only_status is null or x.status = only_status::public.task_status)
        and (before_at is null or (x.created_at, x.id) < (before_at, before_id))
      order by x.created_at desc, x.id desc limit least(page_size, 100) + 1
    ) p
    join public.tasks t on t.id = p.id), '[]'::jsonb);
end;
$$;

create function private.tool_assign_task(
  call_id uuid, assignee uuid, task_title text, task_description text, task_due_at timestamptz
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'assign_task');
  assigned uuid := call.target_id;
begin
  if not call.replayed then
    perform private.require_active_agent(call.organization_id, assignee);
    insert into public.tasks
      (organization_id, title, description, assigned_agent_id, created_by_agent_id, due_at)
    values
      (call.organization_id, task_title, task_description, assignee, call.agent_id, task_due_at)
    returning id into assigned;
    perform private.set_tool_target(call.id, assigned);
  end if;
  return (select private.task_json(t) from public.tasks t
          where t.id = assigned and t.organization_id = call.organization_id);
end;
$$;

-- Internal. Locks a task that the calling agent is part of. Anything else does not exist to it.
create function private.lock_agent_task(call public.tool_invocations, target_task uuid)
returns public.tasks
language plpgsql security definer set search_path = ''
as $$
declare
  task public.tasks;
begin
  select t.* into task from public.tasks t
  where t.id = target_task and t.organization_id = call.organization_id
    and call.agent_id in (t.assigned_agent_id, t.created_by_agent_id)
  for update;
  if not found then
    raise exception 'task not found' using errcode = 'AG002';
  end if;
  return task;
end;
$$;

-- The assignee moves a task along. Only the agent that created a task can cancel it. Completing
-- takes a result, so that is left to submit_result.
create function private.tool_update_task_status(call_id uuid, target_task uuid, new_status text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'update_task_status');
  task public.tasks := private.lock_agent_task(call, target_task);
begin
  if new_status not in ('in_progress', 'blocked', 'cancelled') then
    raise exception 'status not allowed' using errcode = '22023';
  end if;
  if task.status::text = new_status then
    return private.task_json(task);
  end if;
  if task.status in ('completed', 'cancelled') then
    raise exception 'task is closed' using errcode = 'AG003';
  end if;
  if new_status = 'cancelled' and task.created_by_agent_id is distinct from call.agent_id then
    raise exception 'not the creator' using errcode = 'AG006';
  end if;
  if new_status <> 'cancelled' and task.assigned_agent_id is distinct from call.agent_id then
    raise exception 'not the assignee' using errcode = 'AG004';
  end if;
  update public.tasks set status = new_status::public.task_status where id = task.id
  returning * into task;
  perform private.set_tool_target(call.id, task.id);
  return private.task_json(task);
end;
$$;

create function private.tool_submit_result(call_id uuid, target_task uuid, result_body text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'submit_result');
  task public.tasks;
  submitted uuid := call.target_id;
begin
  if not call.replayed then
    task := private.lock_agent_task(call, target_task);
    if task.assigned_agent_id is distinct from call.agent_id then
      raise exception 'not the assignee' using errcode = 'AG004';
    end if;
    if task.status in ('completed', 'cancelled') then
      raise exception 'task is closed' using errcode = 'AG003';
    end if;
    insert into public.task_results (organization_id, task_id, agent_id, body)
    values (call.organization_id, task.id, call.agent_id, result_body)
    returning id into submitted;
    update public.tasks set status = 'completed' where id = task.id;
    perform private.set_tool_target(call.id, submitted);
  end if;
  return (
    select jsonb_build_object('id', r.id, 'taskId', r.task_id, 'submittedAt', r.created_at)
    from public.task_results r where r.id = submitted and r.organization_id = call.organization_id);
end;
$$;

create function private.tool_get_context(call_id uuid, target_task uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'get_context');
  task jsonb;
begin
  if target_task is not null then
    select private.task_json(t) || jsonb_build_object('result', (
        select jsonb_build_object('body', r.body, 'agentId', r.agent_id, 'submittedAt', r.created_at)
        from public.task_results r
        where r.task_id = t.id and r.organization_id = t.organization_id))
    into task
    from public.tasks t
    where t.id = target_task and t.organization_id = call.organization_id
      and call.agent_id in (t.assigned_agent_id, t.created_by_agent_id);
    if not found then
      raise exception 'task not found' using errcode = 'AG002';
    end if;
  end if;
  return jsonb_build_object(
    'organizationName', (select o.name from public.organizations o where o.id = call.organization_id),
    'openTaskCount', (
      select count(*) from public.tasks t
      where t.organization_id = call.organization_id and t.assigned_agent_id = call.agent_id
        and t.status in ('open', 'in_progress', 'blocked')),
    'approvalRequests', coalesce((
      select jsonb_agg(private.approval_json(r) order by r.created_at desc, r.id)
      from public.approval_requests r
      where r.id in (
        select x.id from public.approval_requests x
        where x.organization_id = call.organization_id and x.agent_id = call.agent_id
          and (target_task is null or x.task_id = target_task)
        order by x.created_at desc limit 20)), '[]'::jsonb),
    'task', task);
end;
$$;

create function private.tool_request_approval(
  call_id uuid, request_title text, request_details text, target_task uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'request_approval');
  requested uuid := call.target_id;
begin
  if not call.replayed then
    if target_task is not null then
      perform private.lock_agent_task(call, target_task);
    end if;
    -- Keeps one agent from burying its owners in questions.
    if (select count(*) from public.approval_requests r
        where r.organization_id = call.organization_id and r.agent_id = call.agent_id
          and r.status = 'pending' and r.expires_at > now()) >= 20
    then
      raise exception 'too many pending requests' using errcode = 'AG007';
    end if;
    insert into public.approval_requests (organization_id, agent_id, task_id, title, details)
    values (call.organization_id, call.agent_id, target_task, request_title, request_details)
    returning id into requested;
    perform private.set_tool_target(call.id, requested);
  end if;
  return (select private.approval_json(r) from public.approval_requests r
          where r.id = requested and r.organization_id = call.organization_id);
end;
$$;

-- For people. Returns decided, closed (already decided or expired) or not_found.
create function private.decide_approval_request(
  target_organization uuid, target_request uuid, approve boolean
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  request public.approval_requests;
begin
  if not private.has_role(target_organization, array['owner', 'admin']::public.organization_role[]) then
    raise exception 'not allowed to decide' using errcode = '42501';
  end if;
  select r.* into request from public.approval_requests r
  where r.id = target_request and r.organization_id = target_organization for update;
  if not found then
    return 'not_found';
  end if;
  if request.status <> 'pending' or request.expires_at <= now() then
    return 'closed';
  end if;
  update public.approval_requests
  set status = case when approve then 'approved' else 'denied' end::public.approval_status,
      decided_by = (select auth.uid()), decided_at = now()
  where id = request.id;
  return 'decided';
end;
$$;

-- What the dashboard needs to work out each agent's state, for the caller's organizations. Members
-- cannot read credentials or activity, so this returns only the dates and permissions.
create function private.agent_link_facts()
returns table (
  agent_id uuid, organization_id uuid, disabled boolean, has_live_access boolean, scopes text[],
  verified_at timestamptz, last_success_at timestamptz, last_success_tool text,
  last_failure_at timestamptz, last_failure_kind public.security_event_kind,
  revoked_at timestamptz, expired_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  with access as (
    select c.agent_id, c.scopes, c.last_used_at, c.revoked_at, c.expires_at as ends_at
    from public.agent_credentials c
    union all
    select g.agent_id, g.scopes, g.last_used_at, g.revoked_at,
           case when g.revoked_at is null then least(g.expires_at, n.valid_until) else g.expires_at end
    from public.agent_grants g
    join public.agent_connections n on n.agent_id = g.agent_id
    where g.activated_at is not null
  )
  select a.id, a.organization_id, a.status = 'disabled',
         coalesce(s.live, false), coalesce(p.scopes, '{}'),
         s.verified_at, ok.created_at, ok.tool, bad.last_seen_at, bad.kind, s.revoked_at, s.expired_at
  from public.agents a
  left join lateral (
    select bool_or(x.revoked_at is null and x.ends_at > now()) as live,
           max(x.last_used_at) filter (where x.revoked_at is null and x.ends_at > now()) as verified_at,
           max(x.revoked_at) as revoked_at,
           max(x.ends_at) filter (where x.revoked_at is null and x.ends_at <= now()) as expired_at
    from access x where x.agent_id = a.id
  ) s on true
  left join lateral (
    select array_agg(distinct scope order by scope) as scopes
    from access x, unnest(x.scopes) scope
    where x.agent_id = a.id and x.revoked_at is null and x.ends_at > now()
  ) p on true
  left join lateral (
    select i.created_at, i.tool from public.tool_invocations i
    where i.organization_id = a.organization_id and i.agent_id = a.id and i.outcome = 'succeeded'
    order by i.created_at desc limit 1
  ) ok on true
  left join lateral (
    select e.last_seen_at, e.kind from public.security_events e
    where e.organization_id = a.organization_id and e.agent_id = a.id
      and e.kind not in ('tool_not_permitted', 'rate_limited')
    order by e.last_seen_at desc limit 1
  ) bad on true
  where private.is_member(a.organization_id);
$$;

revoke all on all functions in schema private from public;

grant execute on function
  private.decide_approval_request(uuid, uuid, boolean),
  private.agent_link_facts()
to authenticated;

grant execute on function
  private.begin_tool_call(text, text, text, text, integer, text, text),
  private.finish_tool_call(uuid, text),
  private.tool_get_agent_profile(uuid),
  private.tool_report_status(uuid, text, text),
  private.tool_list_agents(uuid, integer, timestamptz, uuid),
  private.tool_send_message(uuid, uuid, text),
  private.tool_read_messages(uuid, integer, timestamptz, uuid),
  private.tool_get_tasks(uuid, text, integer, timestamptz, uuid),
  private.tool_assign_task(uuid, uuid, text, text, timestamptz),
  private.tool_update_task_status(uuid, uuid, text),
  private.tool_submit_result(uuid, uuid, text),
  private.tool_get_context(uuid, uuid),
  private.tool_request_approval(uuid, text, text, uuid)
to agent_gateway;
