-- A discussion can go on for five rounds instead of three. Nothing else in this function changes.
create or replace function private.speak_as_person(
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
  cross join generate_series(1, least(greatest(rounds, 1), 5)) round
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
