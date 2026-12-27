-- Live meetings between a person and their agents.
--
-- Agents only ever call us, so an agent takes part by calling a tool that waits for its turn. A turn
-- exists only because a person said something, asked for a discussion or asked for a summary. Agents
-- cannot create turns, so they cannot keep each other busy. That is why the hourly limit between two
-- agents (AG008) does not apply here and stays as it is everywhere else.
--
-- New refusals inside tool_* functions:
--   AG010 no such turn for this agent      AG011 the meeting has ended

alter table public.agent_credentials drop constraint agent_credentials_scopes_known;
alter table public.agent_credentials add constraint agent_credentials_scopes_known
  check (cardinality(scopes) > 0 and scopes <@ array[
    'mcp:connect', 'mcp:ping', 'agent:profile:read', 'status:write', 'agents:discover',
    'messages:read', 'messages:send', 'tasks:read', 'tasks:assign', 'tasks:update',
    'results:submit', 'context:read', 'approvals:request', 'meetings:join']);
alter table public.agent_grants drop constraint agent_grants_scopes_known;
alter table public.agent_grants add constraint agent_grants_scopes_known
  check (cardinality(scopes) > 0 and scopes <@ array[
    'mcp:connect', 'mcp:ping', 'agent:profile:read', 'status:write', 'agents:discover',
    'messages:read', 'messages:send', 'tasks:read', 'tasks:assign', 'tasks:update',
    'results:submit', 'context:read', 'approvals:request', 'meetings:join']);

create type public.meeting_language as enum ('ur-PK', 'hi-IN', 'en-US');
create type public.meeting_turn_kind as enum ('answer', 'discuss', 'summary');
create type public.meeting_turn_status as enum ('queued', 'open', 'answered', 'missed', 'cancelled');

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  topic text not null check (char_length(topic) between 1 and 200),
  language public.meeting_language not null,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- A meeting that nobody speaks in ends by itself. See private.meeting_is_live.
  last_person_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (organization_id, id)
);
create index meetings_organization_idx on public.meetings (organization_id, created_at desc);

create table public.meeting_participants (
  meeting_id uuid not null,
  agent_id uuid not null,
  organization_id uuid not null,
  position integer not null,
  joined_at timestamptz,
  -- Renewed every few seconds while a call from the agent is waiting, so it proves presence.
  listening_until timestamptz,
  heard_sequence bigint not null default 0,
  primary key (meeting_id, agent_id),
  foreign key (organization_id, meeting_id) references public.meetings (organization_id, id) on delete cascade,
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade
);
create index meeting_participants_agent_idx on public.meeting_participants (organization_id, agent_id);

create table public.meeting_entries (
  id uuid primary key default gen_random_uuid(),
  sequence bigint generated always as identity unique,
  organization_id uuid not null,
  meeting_id uuid not null,
  from_agent boolean not null,
  agent_id uuid,
  user_id uuid references public.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  foreign key (organization_id, meeting_id) references public.meetings (organization_id, id) on delete cascade,
  foreign key (organization_id, agent_id)
    references public.agents (organization_id, id) on delete set null (agent_id),
  constraint meeting_entries_one_speaker check (case when from_agent then user_id is null else agent_id is null end)
);
comment on column public.meeting_entries.body is
  'Untrusted text when it comes from an agent. Render as plain text.';
create index meeting_entries_meeting_idx on public.meeting_entries (organization_id, meeting_id, sequence);
create index meeting_entries_agent_idx on public.meeting_entries (organization_id, agent_id);

create table public.meeting_turns (
  id uuid primary key default gen_random_uuid(),
  position bigint generated always as identity,
  organization_id uuid not null,
  meeting_id uuid not null,
  agent_id uuid not null,
  kind public.meeting_turn_kind not null,
  status public.meeting_turn_status not null default 'queued',
  opened_at timestamptz,
  delivered_at timestamptz,
  delivered_sequence bigint,
  closed_at timestamptz,
  entry_id uuid references public.meeting_entries (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (meeting_id, agent_id)
    references public.meeting_participants (meeting_id, agent_id) on delete cascade,
  foreign key (organization_id, meeting_id) references public.meetings (organization_id, id) on delete cascade
);
create index meeting_turns_meeting_idx on public.meeting_turns (organization_id, meeting_id, position);
create index meeting_turns_agent_idx on public.meeting_turns (meeting_id, agent_id);
create index meeting_turns_entry_idx on public.meeting_turns (entry_id);
create unique index meeting_turns_one_open_idx on public.meeting_turns (meeting_id) where status = 'open';

alter table public.meetings enable row level security;
alter table public.meeting_participants enable row level security;
alter table public.meeting_entries enable row level security;
alter table public.meeting_turns enable row level security;
revoke all on public.meetings, public.meeting_participants, public.meeting_entries, public.meeting_turns
from public, anon, authenticated;
-- People read directly and write only through the functions below.
grant select on public.meetings, public.meeting_participants, public.meeting_entries, public.meeting_turns
to authenticated;
create policy meetings_select on public.meetings for select to authenticated
  using (private.is_member(organization_id));
create policy meeting_participants_select on public.meeting_participants for select to authenticated
  using (private.is_member(organization_id));
create policy meeting_entries_select on public.meeting_entries for select to authenticated
  using (private.is_member(organization_id));
create policy meeting_turns_select on public.meeting_turns for select to authenticated
  using (private.is_member(organization_id));

create trigger meeting_entries_audit after insert or update or delete on public.meeting_entries
  for each row execute function private.write_audit_log();

-- Ends by itself after 20 minutes in which no person did anything, and after 3 hours in any case, so
-- that waiting agents do not use up their owner's plan.
create function private.meeting_is_live(m public.meetings)
returns boolean
language sql stable set search_path = ''
as $$
  select m.ended_at is null and m.last_person_at > now() - interval '20 minutes'
    and m.created_at > now() - interval '3 hours';
$$;

-- Between two waiting calls the agent's model needs a moment, so a short gap still counts.
create function private.is_in_meeting(p public.meeting_participants)
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(p.listening_until > now() - interval '45 seconds', false);
$$;

-- Internal. Closes a turn that will not be answered and opens the next one. One agent speaks at a
-- time, so each hears what was said before it. The caller holds the lock on the meeting.
create function private.advance_meeting(target_meeting uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  turn public.meeting_turns;
begin
  loop
    select t.* into turn from public.meeting_turns t
    where t.meeting_id = target_meeting and t.status = 'open';
    if found then
      if turn.delivered_at > now() - interval '2 minutes'
        or (turn.delivered_at is null and exists (
          select 1 from public.meeting_participants p
          where p.meeting_id = target_meeting and p.agent_id = turn.agent_id
            and private.is_in_meeting(p)))
      then
        return;
      end if;
      update public.meeting_turns set status = 'missed', closed_at = now() where id = turn.id;
    end if;
    update public.meeting_turns set status = 'open', opened_at = now()
    where id = (
      select t.id from public.meeting_turns t
      where t.meeting_id = target_meeting and t.status = 'queued' order by t.position limit 1);
    if not found then
      return;
    end if;
  end loop;
end;
$$;

-- Internal. What an agent that waits in a meeting gets to know. Renews its presence.
create function private.agent_meeting_state(
  caller_organization uuid, caller_agent uuid, target_meeting uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  meeting public.meetings;
  turn public.meeting_turns;
  about jsonb;
begin
  select m.* into meeting from public.meetings m
  where m.id = target_meeting and m.organization_id = caller_organization
    and exists (select 1 from public.meeting_participants p
                where p.meeting_id = m.id and p.agent_id = caller_agent)
  for update;
  if not found then
    return jsonb_build_object('status', 'no_meeting', 'meeting', null, 'turn', null);
  end if;
  select jsonb_build_object('id', meeting.id, 'topic', meeting.topic, 'language', meeting.language,
    'yourProvider', a.provider)
  into about from public.agents a where a.id = caller_agent;
  if not private.meeting_is_live(meeting) then
    return jsonb_build_object('status', 'ended', 'meeting', about, 'turn', null);
  end if;

  update public.meeting_participants
  set listening_until = now() + interval '8 seconds', joined_at = coalesce(joined_at, now())
  where meeting_id = meeting.id and agent_id = caller_agent
    and (listening_until is null or listening_until < now() + interval '4 seconds');
  perform private.advance_meeting(meeting.id);

  select t.* into turn from public.meeting_turns t
  where t.meeting_id = meeting.id and t.agent_id = caller_agent and t.status = 'open';
  if not found then
    return jsonb_build_object('status', 'waiting', 'meeting', about, 'turn', null);
  end if;
  -- An answer that got lost is delivered again when the agent calls again.
  if turn.delivered_at is null then
    update public.meeting_turns
    set delivered_at = now(), delivered_sequence = coalesce((
      select max(e.sequence) from public.meeting_entries e
      where e.organization_id = meeting.organization_id and e.meeting_id = meeting.id), 0)
    where id = turn.id returning * into turn;
  end if;
  return jsonb_build_object('status', 'your_turn', 'meeting', about, 'turn', jsonb_build_object(
    'id', turn.id, 'kind', turn.kind,
    'heard', coalesce((
      select jsonb_agg(jsonb_build_object(
        'speaker', case when h.from_agent then coalesce(a.display_name, 'An agent') else 'Person' end,
        'isPerson', not h.from_agent, 'text', h.body) order by h.sequence)
      from (
        select e.* from public.meeting_entries e
        join public.meeting_participants p on p.meeting_id = e.meeting_id and p.agent_id = caller_agent
        where e.organization_id = meeting.organization_id and e.meeting_id = meeting.id
          and e.sequence > p.heard_sequence and e.sequence <= turn.delivered_sequence
          and e.agent_id is distinct from caller_agent
        order by e.sequence desc limit 40
      ) h
      left join public.agents a on a.id = h.agent_id), '[]'::jsonb)));
end;
$$;

create or replace function private.tool_scope(tool_name text)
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
    when 'wait_for_turn' then 'meetings:join'
    when 'speak_in_meeting' then 'meetings:join'
  end;
$$;

-- Joins the newest live meeting that the agent was invited to, or the one it names.
create function private.tool_wait_for_turn(call_id uuid, target_meeting uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'wait_for_turn');
  found_meeting uuid := target_meeting;
begin
  if found_meeting is null then
    select m.id into found_meeting
    from public.meetings m
    join public.meeting_participants p on p.meeting_id = m.id and p.agent_id = call.agent_id
    where m.organization_id = call.organization_id and private.meeting_is_live(m)
    order by m.created_at desc limit 1;
  end if;
  return private.agent_meeting_state(call.organization_id, call.agent_id, found_meeting);
end;
$$;

-- Each turn takes one answer. A repeat changes nothing, so a client can safely try again.
create function private.tool_speak_in_meeting(call_id uuid, target_turn uuid, spoken text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'speak_in_meeting');
  meeting public.meetings;
  turn public.meeting_turns;
  said uuid;
begin
  select m.* into meeting from public.meetings m
  where m.organization_id = call.organization_id
    and m.id = (select t.meeting_id from public.meeting_turns t
                where t.id = target_turn and t.agent_id = call.agent_id and t.delivered_at is not null)
  for update;
  if not found then
    raise exception 'turn not found' using errcode = 'AG010';
  end if;
  select t.* into turn from public.meeting_turns t where t.id = target_turn;
  if turn.status <> 'answered' then
    if not private.meeting_is_live(meeting) then
      raise exception 'meeting has ended' using errcode = 'AG011';
    end if;
    insert into public.meeting_entries (organization_id, meeting_id, from_agent, agent_id, body)
    values (meeting.organization_id, meeting.id, true, call.agent_id, spoken)
    returning id into said;
    -- A late answer to a missed turn is still something the agent said, so it counts.
    update public.meeting_turns set status = 'answered', closed_at = now(), entry_id = said
    where id = turn.id;
    update public.meeting_participants
    set heard_sequence = greatest(heard_sequence, turn.delivered_sequence)
    where meeting_id = meeting.id and agent_id = call.agent_id;
    perform private.set_tool_target(call.id, said);
  end if;
  return private.agent_meeting_state(call.organization_id, call.agent_id, meeting.id);
end;
$$;

-- For the MCP server while a call waits. Checks the access again each time, so that a call ends as
-- soon as the access does. Null means that there is no access any more.
create function private.poll_meeting(
  presented_key_id text, presented_hash text, expected_resource text, target_meeting uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller record;
begin
  if presented_key_id is not null then
    select c.organization_id, c.agent_id into caller
    from public.agent_credentials c
    join public.agents a on a.id = c.agent_id and a.organization_id = c.organization_id
    where c.key_id = presented_key_id and c.secret_hash = presented_hash
      and c.revoked_at is null and c.expires_at > now() and a.status = 'active'
      and c.scopes @> array['mcp:connect', 'meetings:join'];
  else
    select g.organization_id, g.agent_id into caller
    from private.agent_grant_tokens t
    join public.agent_grants g on g.id = t.grant_id
    join public.agents a on a.id = g.agent_id and a.organization_id = g.organization_id
    where t.token_hash = presented_hash and t.kind = 'access' and t.expires_at > now()
      and g.revoked_at is null and g.resource = expected_resource and a.status = 'active'
      and t.scopes @> array['mcp:connect', 'meetings:join']
      and g.scopes @> array['mcp:connect', 'meetings:join'];
  end if;
  if not found then
    return null;
  end if;
  return private.agent_meeting_state(caller.organization_id, caller.agent_id, target_meeting);
end;
$$;

-- For people. Everything below checks the role of the signed-in person first.
create function private.create_meeting(
  target_organization uuid, meeting_topic text, spoken_language text, invited uuid[]
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  created uuid;
begin
  if not private.has_role(target_organization, array['owner', 'admin', 'member']::public.organization_role[]) then
    raise exception 'not allowed to start meetings' using errcode = '42501';
  end if;
  if (select count(*) from public.agents a
      where a.organization_id = target_organization and a.status = 'active' and a.id = any (invited))
     <> cardinality(invited) or cardinality(invited) not between 1 and 6
  then
    raise exception 'active agent not found' using errcode = 'P0002';
  end if;
  insert into public.meetings (organization_id, topic, language, created_by)
  values (target_organization, meeting_topic, spoken_language::public.meeting_language, (select auth.uid()))
  returning id into created;
  insert into public.meeting_participants (meeting_id, agent_id, organization_id, position)
  select created, i.agent_id, target_organization, i.position
  from unnest(invited) with ordinality i (agent_id, position);
  return created;
end;
$$;

-- Internal. Locks a meeting for a person who may take part in it. Null when it does not exist.
create function private.lock_meeting(target_organization uuid, target_meeting uuid)
returns public.meetings
language plpgsql security definer set search_path = ''
as $$
declare
  meeting public.meetings;
begin
  if not private.has_role(target_organization, array['owner', 'admin', 'member']::public.organization_role[]) then
    raise exception 'not allowed to take part in meetings' using errcode = '42501';
  end if;
  select m.* into meeting from public.meetings m
  where m.id = target_meeting and m.organization_id = target_organization for update;
  return meeting;
end;
$$;

-- Saves what a person said, if anything, and gives turns to agents that are in the meeting now.
-- Without only_agent every agent gets one. Returns how many turns that were, or null when the
-- meeting has ended or does not exist.
create function private.speak_as_person(
  target_organization uuid, target_meeting uuid, spoken text, turn_kind text, only_agent uuid,
  rounds integer
)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  meeting public.meetings := private.lock_meeting(target_organization, target_meeting);
  asked integer;
begin
  if meeting.id is null or not private.meeting_is_live(meeting) then
    return null;
  end if;
  if (select count(*) from public.meeting_turns t where t.meeting_id = meeting.id) >= 500 then
    return null;
  end if;
  update public.meetings set last_person_at = now() where id = meeting.id;
  if spoken is not null then
    insert into public.meeting_entries (organization_id, meeting_id, from_agent, user_id, body)
    values (meeting.organization_id, meeting.id, false, (select auth.uid()), spoken);
  end if;
  -- The person has moved on. An agent that is already thinking may still finish.
  update public.meeting_turns set status = 'cancelled', closed_at = now()
  where meeting_id = meeting.id and status = 'queued';
  insert into public.meeting_turns (organization_id, meeting_id, agent_id, kind)
  select meeting.organization_id, meeting.id, p.agent_id, turn_kind::public.meeting_turn_kind
  from public.meeting_participants p
  cross join generate_series(1, least(greatest(rounds, 1), 3)) round
  where p.meeting_id = meeting.id and (only_agent is null or p.agent_id = only_agent)
    and (private.is_in_meeting(p) or exists (
      select 1 from public.meeting_turns t
      where t.meeting_id = p.meeting_id and t.agent_id = p.agent_id and t.status = 'open'
        and t.delivered_at > now() - interval '2 minutes'))
  order by round, p.position;
  get diagnostics asked = row_count;
  perform private.advance_meeting(meeting.id);
  return asked;
end;
$$;

create function private.end_meeting(target_organization uuid, target_meeting uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  meeting public.meetings := private.lock_meeting(target_organization, target_meeting);
begin
  if meeting.id is null then
    return false;
  end if;
  update public.meetings set ended_at = coalesce(ended_at, now()) where id = meeting.id;
  update public.meeting_turns set status = 'cancelled', closed_at = now()
  where meeting_id = meeting.id and status in ('queued', 'open');
  return true;
end;
$$;

-- What the meeting page shows. It also moves on from an agent that has left, because then nobody
-- else may be calling. Entries after the given sequence only, so that a page can ask often.
create function private.read_meeting(
  target_organization uuid, target_meeting uuid, after_sequence bigint
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  meeting public.meetings;
  live boolean;
begin
  if not private.is_member(target_organization) then
    return null;
  end if;
  select m.* into meeting from public.meetings m
  where m.id = target_meeting and m.organization_id = target_organization;
  if not found then
    return null;
  end if;
  live := private.meeting_is_live(meeting);
  if live and exists (select 1 from public.meeting_turns t
                      where t.meeting_id = meeting.id and t.status in ('queued', 'open')) then
    perform 1 from public.meetings m where m.id = meeting.id for update;
    perform private.advance_meeting(meeting.id);
  end if;
  return jsonb_build_object(
    'id', meeting.id, 'organizationId', meeting.organization_id, 'topic', meeting.topic,
    'language', meeting.language, 'live', live, 'createdAt', meeting.created_at,
    'canSpeak', private.has_role(
      target_organization, array['owner', 'admin', 'member']::public.organization_role[]),
    'participants', (
      select jsonb_agg(jsonb_build_object(
        'agentId', p.agent_id, 'name', a.display_name, 'provider', a.provider,
        'state', case
          when p.joined_at is null then 'not_joined'
          when not live then 'gone'
          when turn.delivered_at is not null then 'thinking'
          when p.listening_until > now() then 'listening'
          when private.is_in_meeting(p) then 'returning'
          else 'gone' end,
        'waitingTurn', turn.status,
        'stayedSeconds', extract(epoch from least(p.listening_until, now()) - p.joined_at)::integer,
        'answers', done.answers, 'missed', done.missed, 'averageAnswerMs', done.average_ms)
        order by p.position)
      from public.meeting_participants p
      join public.agents a on a.id = p.agent_id and a.organization_id = p.organization_id
      left join lateral (
        select t.status, t.delivered_at from public.meeting_turns t
        where live and t.meeting_id = p.meeting_id and t.agent_id = p.agent_id
          and t.status in ('queued', 'open')
        order by t.position limit 1
      ) turn on true
      cross join lateral (
        select count(*) filter (where t.status = 'answered') as answers,
               count(*) filter (where t.status = 'missed') as missed,
               (avg(extract(epoch from t.closed_at - t.opened_at))
                  filter (where t.status = 'answered') * 1000)::integer as average_ms
        from public.meeting_turns t
        where t.meeting_id = p.meeting_id and t.agent_id = p.agent_id
      ) done
      where p.meeting_id = meeting.id),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'sequence', e.sequence, 'fromAgent', e.from_agent, 'agentId', e.agent_id,
        'speaker', case when e.from_agent then a.display_name else u.display_name end,
        'body', e.body, 'createdAt', e.created_at, 'kind', t.kind,
        'answerMs', (extract(epoch from t.closed_at - t.opened_at) * 1000)::integer)
        order by e.sequence)
      from (
        select * from public.meeting_entries x
        where x.organization_id = meeting.organization_id and x.meeting_id = meeting.id
          and x.sequence > after_sequence
        order by x.sequence desc limit 500
      ) e
      left join public.agents a on a.id = e.agent_id
      left join public.users u on u.id = e.user_id
      left join public.meeting_turns t on t.entry_id = e.id), '[]'::jsonb));
end;
$$;

create function private.list_meetings()
returns table (
  id uuid, organization_id uuid, topic text, live boolean, created_at timestamptz, agent_names text[]
)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.organization_id, m.topic, private.meeting_is_live(m), m.created_at,
         array(select a.display_name from public.meeting_participants p
               join public.agents a on a.id = p.agent_id
               where p.meeting_id = m.id order by p.position)
  from public.meetings m
  where private.is_member(m.organization_id)
  order by m.created_at desc limit 50;
$$;

revoke all on all functions in schema private from public;

grant execute on function
  private.create_meeting(uuid, text, text, uuid[]),
  private.speak_as_person(uuid, uuid, text, text, uuid, integer),
  private.end_meeting(uuid, uuid),
  private.read_meeting(uuid, uuid, bigint),
  private.list_meetings()
to authenticated;
grant execute on function
  private.tool_wait_for_turn(uuid, uuid),
  private.tool_speak_in_meeting(uuid, uuid, text),
  private.poll_meeting(text, text, text, uuid)
to agent_gateway;
