-- Minutes of each meeting, and what an agent remembers from its earlier meetings.
--
-- When a meeting ends, one agent that is still there gets a last turn and writes the minutes. This
-- server calls no model, so minutes exist only when an agent really wrote them. Minutes stay an entry
-- of the meeting, and memory is read from the saved entries, so nothing is stored twice.
--
-- To agents a minutes turn looks like a summary turn, and memory arrives with their first turn. So
-- there is no new tool and no new permission, and connected agents stay connected.

alter table public.meeting_turns add column is_minutes boolean not null default false;
comment on column public.meeting_turns.is_minutes is
  'The last turn of a meeting that has ended. Its entry is the minutes.';
create index meeting_turns_minutes_idx on public.meeting_turns (meeting_id)
  where is_minutes or kind = 'summary';

-- Internal. Whether this turn can still bring the minutes. Agents that left must not keep it open.
create function private.is_minutes_pending(t public.meeting_turns)
returns boolean
language sql stable set search_path = ''
as $$
  select t.is_minutes and t.status in ('queued', 'open') and t.created_at > now() - interval '10 minutes';
$$;

-- Internal. The minutes, or else the last summary that a person asked for during the meeting. Null
-- when no agent wrote either.
create function private.meeting_minutes(target_meeting uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'body', e.body, 'author', a.display_name, 'provider', a.provider, 'atEnd', t.is_minutes,
    'createdAt', e.created_at)
  from public.meeting_turns t
  join public.meeting_entries e on e.id = t.entry_id
  left join public.agents a on a.id = e.agent_id
  where t.meeting_id = target_meeting and (t.is_minutes or t.kind = 'summary')
  order by t.is_minutes desc, e.sequence desc limit 1;
$$;

-- Internal. The name of the agent that is asked for the minutes now, or null.
create function private.minutes_writer(target_meeting uuid)
returns text
language sql stable set search_path = ''
as $$
  select a.display_name from public.meeting_turns t
  join public.agents a on a.id = t.agent_id
  where t.meeting_id = target_meeting and private.is_minutes_pending(t)
  order by t.status = 'open' desc, t.position limit 1;
$$;

-- Internal. Ends a meeting once and asks the agents that are there for the minutes. They are asked
-- one after the other until one has written them. The caller holds the lock on the meeting.
create function private.close_meeting(target_meeting uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.meetings
  set ended_at = least(now(), last_person_at + interval '20 minutes', created_at + interval '3 hours')
  where id = target_meeting and ended_at is null;
  if not found then
    return;
  end if;
  insert into public.meeting_turns (organization_id, meeting_id, agent_id, kind, is_minutes)
  select p.organization_id, p.meeting_id, p.agent_id, 'summary', true
  from public.meeting_participants p
  where p.meeting_id = target_meeting
    and exists (select 1 from public.meeting_entries e
                where e.organization_id = p.organization_id and e.meeting_id = p.meeting_id
                  and e.from_agent)
    and (private.is_in_meeting(p) or exists (
      select 1 from public.meeting_turns t
      where t.meeting_id = p.meeting_id and t.agent_id = p.agent_id and t.status = 'open'
        and t.delivered_at > now() - interval '2 minutes'))
  order by p.position;
  update public.meeting_turns set status = 'cancelled', closed_at = now()
  where meeting_id = target_meeting and status in ('queued', 'open') and not is_minutes;
  perform private.advance_meeting(target_meeting);
end;
$$;

-- Internal. What an agent keeps from its last three meetings: the minutes and its own words. Only
-- meetings that it really joined.
create function private.agent_memory(caller_organization uuid, caller_agent uuid, except_meeting uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'topic', r.topic, 'createdAt', r.created_at, 'minutes', private.meeting_minutes(r.id),
    'said', coalesce((
      select jsonb_agg(
        case when char_length(w.body) > 500 then left(w.body, 500) || '…' else w.body end
        order by w.sequence)
      from (
        select e.body, e.sequence from public.meeting_entries e
        where e.organization_id = caller_organization and e.meeting_id = r.id
          and e.agent_id = caller_agent
          and not exists (select 1 from public.meeting_turns t where t.entry_id = e.id and t.is_minutes)
        order by e.sequence desc limit 5
      ) w), '[]'::jsonb)) order by r.created_at), '[]'::jsonb)
  from (
    select m.id, m.topic, m.created_at
    from public.meeting_participants p
    join public.meetings m on m.id = p.meeting_id
    where p.organization_id = caller_organization and p.agent_id = caller_agent
      and p.joined_at is not null and m.id <> except_meeting and not private.meeting_is_live(m)
      and exists (select 1 from public.meeting_entries e
                  where e.organization_id = m.organization_id and e.meeting_id = m.id and e.from_agent)
    order by m.created_at desc limit 3
  ) r;
$$;

-- As before. New: an agent that was asked for the minutes gets a minute to come back, because it may
-- still be thinking about its last answer.
create or replace function private.advance_meeting(target_meeting uuid)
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
        or (turn.is_minutes and turn.delivered_at is null
          and turn.opened_at > now() - interval '1 minute')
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

-- As before. New: a meeting that ended by itself is closed here, the minutes are asked for, and the
-- first turn in a meeting brings the memory.
create or replace function private.agent_meeting_state(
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
    perform private.close_meeting(meeting.id);
    -- An agent that has left can be the one that is asked, so move on first.
    perform private.advance_meeting(meeting.id);
  end if;
  if not private.meeting_is_live(meeting) and not exists (
    select 1 from public.meeting_turns t
    where t.meeting_id = meeting.id and t.agent_id = caller_agent and private.is_minutes_pending(t))
  then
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
    'id', turn.id, 'kind', turn.kind, 'isMinutes', turn.is_minutes,
    'memory', case
      when turn.is_minutes or exists (
        select 1 from public.meeting_turns t
        where t.meeting_id = meeting.id and t.agent_id = caller_agent and t.status = 'answered')
      then '[]'::jsonb
      else private.agent_memory(meeting.organization_id, caller_agent, meeting.id) end,
    'heard', coalesce((
      select jsonb_agg(jsonb_build_object(
        'speaker', case when h.from_agent then coalesce(a.display_name, 'An agent') else 'Person' end,
        'isPerson', not h.from_agent, 'text', h.body) order by h.sequence)
      from (
        select e.* from public.meeting_entries e
        join public.meeting_participants p on p.meeting_id = e.meeting_id and p.agent_id = caller_agent
        where e.organization_id = meeting.organization_id and e.meeting_id = meeting.id
          and e.sequence <= turn.delivered_sequence
          -- Minutes are written from what was saved, not from what the agent still remembers.
          and (turn.is_minutes
            or (e.sequence > p.heard_sequence and e.agent_id is distinct from caller_agent))
        order by e.sequence desc limit case when turn.is_minutes then 120 else 40 end
      ) h
      left join public.agents a on a.id = h.agent_id), '[]'::jsonb)));
end;
$$;

-- As before. New: also finds a meeting that has ended and still wants minutes from this agent.
create or replace function private.tool_wait_for_turn(call_id uuid, target_meeting uuid)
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
    where m.organization_id = call.organization_id and (private.meeting_is_live(m) or exists (
      select 1 from public.meeting_turns t
      where t.meeting_id = m.id and t.agent_id = call.agent_id and private.is_minutes_pending(t)))
    order by m.created_at desc limit 1;
  end if;
  return private.agent_meeting_state(call.organization_id, call.agent_id, found_meeting);
end;
$$;

-- As before. New: takes the minutes once, and the answer an agent was working on when the meeting
-- ended, as long as that agent is still asked for the minutes.
create or replace function private.tool_speak_in_meeting(call_id uuid, target_turn uuid, spoken text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'speak_in_meeting');
  meeting public.meetings;
  turn public.meeting_turns;
  said uuid;
  accepted boolean;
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
    if turn.is_minutes then
      accepted := turn.status in ('open', 'missed') and turn.created_at > now() - interval '10 minutes'
        and not exists (select 1 from public.meeting_turns t
                        where t.meeting_id = meeting.id and t.is_minutes and t.status = 'answered');
    else
      accepted := private.meeting_is_live(meeting) or exists (
        select 1 from public.meeting_turns t
        where t.meeting_id = meeting.id and t.agent_id = call.agent_id
          and private.is_minutes_pending(t));
    end if;
    if not accepted then
      raise exception 'meeting has ended' using errcode = 'AG011';
    end if;
    insert into public.meeting_entries (organization_id, meeting_id, from_agent, agent_id, body)
    values (meeting.organization_id, meeting.id, true, call.agent_id, spoken)
    returning id into said;
    -- A late answer to a missed turn is still something the agent said, so it counts.
    update public.meeting_turns set status = 'answered', closed_at = now(), entry_id = said
    where id = turn.id;
    if turn.is_minutes then
      update public.meeting_turns set status = 'cancelled', closed_at = now()
      where meeting_id = meeting.id and status in ('queued', 'open');
    end if;
    update public.meeting_participants
    set heard_sequence = greatest(heard_sequence, turn.delivered_sequence)
    where meeting_id = meeting.id and agent_id = call.agent_id;
    perform private.set_tool_target(call.id, said);
  end if;
  return private.agent_meeting_state(call.organization_id, call.agent_id, meeting.id);
end;
$$;

create or replace function private.end_meeting(target_organization uuid, target_meeting uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  meeting public.meetings := private.lock_meeting(target_organization, target_meeting);
begin
  if meeting.id is null then
    return false;
  end if;
  perform private.close_meeting(meeting.id);
  return true;
end;
$$;

-- As before. New: the entry with the minutes is marked, and the page learns who is writing them.
create or replace function private.read_meeting(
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
  if exists (select 1 from public.meeting_turns t
                      where t.meeting_id = meeting.id and t.status in ('queued', 'open')) then
    perform 1 from public.meetings m where m.id = meeting.id for update;
    perform private.advance_meeting(meeting.id);
  end if;
  return jsonb_build_object(
    'id', meeting.id, 'organizationId', meeting.organization_id, 'topic', meeting.topic,
    'language', meeting.language, 'live', live, 'createdAt', meeting.created_at,
    'minutesBy', private.minutes_writer(meeting.id),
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
        where t.meeting_id = p.meeting_id and t.agent_id = p.agent_id and not t.is_minutes
      ) done
      where p.meeting_id = meeting.id),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'sequence', e.sequence, 'fromAgent', e.from_agent, 'agentId', e.agent_id,
        'speaker', case when e.from_agent then a.display_name else u.display_name end,
        'body', e.body, 'createdAt', e.created_at, 'kind', t.kind,
        'isMinutes', coalesce(t.is_minutes, false),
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

-- For people: what the agents of one provider keep from their meetings, newest meeting first.
create function private.list_meeting_memory(only_provider text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(r.memory order by r.created_at desc), '[]'::jsonb)
  from (
    select m.created_at, jsonb_build_object(
      'meetingId', m.id, 'organizationId', m.organization_id, 'topic', m.topic,
      'language', m.language, 'createdAt', m.created_at, 'agentId', a.id,
      'agentName', a.display_name, 'minutes', private.meeting_minutes(m.id),
      'minutesBy', private.minutes_writer(m.id), 'statementCount', said.total,
      'statements', said.latest) as memory
    from public.agents a
    join public.meeting_participants p on p.organization_id = a.organization_id and p.agent_id = a.id
    join public.meetings m on m.id = p.meeting_id
    cross join lateral (
      select count(*) as total,
             coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'body', w.body, 'createdAt', w.created_at)
               order by w.sequence) filter (where w.newest <= 30), '[]'::jsonb) as latest
      from (
        select e.*, row_number() over (order by e.sequence desc) as newest
        from public.meeting_entries e
        where e.organization_id = m.organization_id and e.meeting_id = m.id and e.agent_id = a.id
          and not exists (select 1 from public.meeting_turns t where t.entry_id = e.id and t.is_minutes)
      ) w
    ) said
    where a.provider::text = only_provider and private.is_member(a.organization_id)
      and p.joined_at is not null
    order by m.created_at desc limit 10
  ) r;
$$;

-- For people: the newest meeting that has ended and in which an agent spoke, with its minutes. Null
-- when there is none.
create function private.read_last_minutes()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'meetingId', m.id, 'organizationId', m.organization_id, 'topic', m.topic,
    'language', m.language, 'createdAt', m.created_at, 'minutes', private.meeting_minutes(m.id),
    'minutesBy', private.minutes_writer(m.id))
  from public.meetings m
  where private.is_member(m.organization_id) and not private.meeting_is_live(m)
    and exists (select 1 from public.meeting_entries e
                where e.organization_id = m.organization_id and e.meeting_id = m.id and e.from_agent)
  order by m.created_at desc limit 1;
$$;

revoke all on all functions in schema private from public;
grant execute on function
  private.list_meeting_memory(text),
  private.read_last_minutes()
to authenticated;
