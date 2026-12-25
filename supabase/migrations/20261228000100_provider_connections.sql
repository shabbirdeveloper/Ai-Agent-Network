-- What a guided provider connection needs: how far a connection has got, one live credential at a
-- time, ending all access at once, messages to people, and limits on agents that keep each other busy.
--
-- New refusals inside tool_* functions, next to the ones in the previous migration:
--   AG008 these two agents have exchanged too much without a person
--   AG009 too many messages to people

create type public.connection_step as enum ('initialized', 'tools_listed');

create table public.connection_steps (
  -- The credential or grant that was used. No foreign key, so that history outlives it.
  credential_id uuid not null,
  step public.connection_step not null,
  organization_id uuid not null,
  agent_id uuid not null,
  client_name text check (char_length(client_name) between 1 and 80),
  client_version text check (char_length(client_version) between 1 and 40),
  protocol_version text check (char_length(protocol_version) between 1 and 40),
  occurrences integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (credential_id, step),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade
);
comment on table public.connection_steps is
  'One row per credential and protocol step, so that repeats cannot fill the table.';
comment on column public.connection_steps.client_name is
  'What the client calls itself. Untrusted, and no proof of which product it is.';
create index connection_steps_agent_idx on public.connection_steps (organization_id, agent_id, last_at desc);

alter table public.connection_steps enable row level security;
revoke all on public.connection_steps from public, anon, authenticated;
grant select on public.connection_steps to authenticated;
create policy connection_steps_select on public.connection_steps for select to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.organization_role[]));

-- Checks the credential itself, so that the MCP server cannot record a step for another agent.
create function private.record_connection_step(
  presented_key_id text,
  presented_hash text,
  expected_resource text,
  reached public.connection_step,
  reported_name text,
  reported_version text,
  reported_protocol text
)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.connection_steps
    (credential_id, step, organization_id, agent_id, client_name, client_version, protocol_version)
  select caller.id, reached, caller.organization_id, caller.agent_id,
         reported_name, reported_version, reported_protocol
  from (
    select c.id, c.organization_id, c.agent_id
    from public.agent_credentials c
    where c.key_id = presented_key_id and c.secret_hash = presented_hash
      and c.revoked_at is null and c.expires_at > now()
    union all
    select g.id, g.organization_id, g.agent_id
    from private.agent_grant_tokens t
    join public.agent_grants g on g.id = t.grant_id
    where presented_key_id is null and t.token_hash = presented_hash and t.kind = 'access'
      and t.expires_at > now() and g.revoked_at is null and g.resource = expected_resource
  ) caller
  join public.agents a on a.id = caller.agent_id and a.status = 'active'
  on conflict (credential_id, step) do update
  set occurrences = public.connection_steps.occurrences + 1, last_at = now(),
      client_name = coalesce(excluded.client_name, public.connection_steps.client_name),
      client_version = coalesce(excluded.client_version, public.connection_steps.client_version),
      protocol_version = coalesce(excluded.protocol_version, public.connection_steps.protocol_version);
$$;

-- Issues a credential and ends every other fixed credential of the agent in the same step. Null
-- scopes keep those of the newest credential, unless that one was revoked: then a person must
-- choose again. Returns no row when there is nothing to keep.
create function private.replace_agent_credential(
  target_organization uuid,
  target_agent uuid,
  credential_name text,
  credential_key_id text,
  credential_secret_hash text,
  credential_scopes text[],
  credential_expires_at timestamptz
)
returns table (id uuid, scopes text[])
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  kept text[] := credential_scopes;
  created uuid;
begin
  if not private.has_role(target_organization, array['owner', 'admin']::public.organization_role[]) then
    raise exception 'not allowed to issue credentials' using errcode = '42501';
  end if;
  -- Two replacements at once wait for each other, so only the later one stays live.
  perform 1 from public.agents a
  where a.id = target_agent and a.organization_id = target_organization and a.status = 'active'
  for no key update;
  if not found then
    raise exception 'active agent not found' using errcode = 'P0002';
  end if;
  if kept is null then
    select case when c.revoked_at is null then c.scopes end into kept
    from public.agent_credentials c
    where c.agent_id = target_agent and c.organization_id = target_organization
    order by c.created_at desc, c.id limit 1;
    if kept is null then
      return;
    end if;
  end if;
  update public.agent_credentials c set revoked_at = now()
  where c.agent_id = target_agent and c.organization_id = target_organization and c.revoked_at is null;
  created := private.issue_agent_credential(
    target_organization, target_agent, credential_name, credential_key_id, credential_secret_hash,
    kept, credential_expires_at);
  return query select created, kept;
end;
$$;

-- Ends all access of an agent at once: fixed credentials and OAuth connections. The agent stays
-- registered. Returns false when it does not exist in that organization.
create function private.disconnect_agent(target_organization uuid, target_agent uuid)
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
  if not found then
    return false;
  end if;
  update public.agent_credentials set revoked_at = now()
  where agent_id = target_agent and revoked_at is null;
  perform private.end_agent_grants(target_agent);
  update public.agent_connections
  set status = 'revoked', verified_at = null, client_name = null, provider_confirmed = false,
      valid_until = null
  where agent_id = target_agent and status <> 'disconnected';
  return true;
end;
$$;

create index tool_invocations_ping_idx on public.tool_invocations (agent_id, created_at)
  where tool = 'ping' and outcome = 'succeeded';

-- As before, and also says when access that is live now first completed a ping. That is what a
-- guided connection counts as verified: signing in alone does not show that tools work. The client
-- name is what the client calls itself.
drop function private.agent_link_facts();
create function private.agent_link_facts()
returns table (
  agent_id uuid, organization_id uuid, disabled boolean, has_live_access boolean, scopes text[],
  verified_at timestamptz, last_success_at timestamptz, last_success_tool text,
  last_failure_at timestamptz, last_failure_kind public.security_event_kind,
  revoked_at timestamptz, expired_at timestamptz, ping_verified_at timestamptz, client_name text
)
language sql stable security definer set search_path = ''
as $$
  with access as (
    select c.id, c.agent_id, c.scopes, c.last_used_at, c.revoked_at, c.expires_at as ends_at
    from public.agent_credentials c
    union all
    select g.id, g.agent_id, g.scopes, g.last_used_at, g.revoked_at,
           case when g.revoked_at is null then least(g.expires_at, n.valid_until) else g.expires_at end
    from public.agent_grants g
    join public.agent_connections n on n.agent_id = g.agent_id
    where g.activated_at is not null
  )
  select a.id, a.organization_id, a.status = 'disabled',
         coalesce(s.live, false), coalesce(p.scopes, '{}'),
         s.verified_at, ok.created_at, ok.tool, bad.last_seen_at, bad.kind, s.revoked_at, s.expired_at,
         ping.created_at, client.client_name
  from public.agents a
  left join lateral (
    select bool_or(x.revoked_at is null and x.ends_at > now()) as live,
           array_agg(x.id) filter (where x.revoked_at is null and x.ends_at > now()) as live_ids,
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
    select i.created_at from public.tool_invocations i
    where i.agent_id = a.id and i.tool = 'ping' and i.outcome = 'succeeded'
      and i.credential_id = any (s.live_ids)
    order by i.created_at limit 1
  ) ping on true
  left join lateral (
    select e.last_seen_at, e.kind from public.security_events e
    where e.organization_id = a.organization_id and e.agent_id = a.id
      and e.kind not in ('tool_not_permitted', 'rate_limited')
    order by e.last_seen_at desc limit 1
  ) bad on true
  left join lateral (
    select n.client_name from public.connection_steps n
    where n.organization_id = a.organization_id and n.agent_id = a.id
      and n.credential_id = any (s.live_ids) and n.client_name is not null
    order by n.last_at desc limit 1
  ) client on true
  where private.is_member(a.organization_id);
$$;

-- Internal. Two agents that answer each other could go on for ever. After 20 messages and tasks
-- between the same two in an hour, in either direction, they have to wait.
create function private.limit_agent_exchange(target_organization uuid, one uuid, other uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(
    hashtextextended('exchange:' || least(one, other)::text || ':' || greatest(one, other)::text, 0));
  if (
    select count(*) from (
      select 1 from public.messages m
      where m.organization_id = target_organization and m.created_at > now() - interval '1 hour'
        and (m.sender_agent_id, m.recipient_agent_id) in ((one, other), (other, one))
      union all
      select 1 from public.tasks t
      where t.organization_id = target_organization and t.created_at > now() - interval '1 hour'
        and (t.created_by_agent_id, t.assigned_agent_id) in ((one, other), (other, one))
    ) exchanged) >= 20
  then
    raise exception 'too many exchanges between two agents' using errcode = 'AG008';
  end if;
end;
$$;

-- As before, and a message without a recipient goes to the people of the organization.
create or replace function private.tool_send_message(call_id uuid, recipient uuid, message_body text)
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
    if recipient is not null then
      perform private.require_active_agent(call.organization_id, recipient);
      perform private.limit_agent_exchange(call.organization_id, call.agent_id, recipient);
    else
      perform pg_advisory_xact_lock(hashtextextended('people:' || call.agent_id::text, 0));
      if (select count(*) from public.messages m
          where m.organization_id = call.organization_id and m.sender_agent_id = call.agent_id
            and m.recipient_agent_id is null and m.created_at > now() - interval '1 hour') >= 30
      then
        raise exception 'too many messages to people' using errcode = 'AG009';
      end if;
    end if;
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

create or replace function private.tool_assign_task(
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
    perform private.limit_agent_exchange(call.organization_id, call.agent_id, assignee);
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

revoke all on all functions in schema private from public;

grant execute on function
  private.replace_agent_credential(uuid, uuid, text, text, text, text[], timestamptz),
  private.disconnect_agent(uuid, uuid),
  private.agent_link_facts()
to authenticated;
grant execute on function
  private.record_connection_step(text, text, text, public.connection_step, text, text, text)
to agent_gateway;

-- Supabase Realtime applies each subscriber's SELECT policies and column grants to these events.
-- Credentials, grants and the audit log stay out.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.agents, public.task_results, public.tool_invocations, public.security_events,
      public.connection_steps;
  end if;
end;
$$;
