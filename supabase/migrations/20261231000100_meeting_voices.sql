-- Natural voices for meetings, from a paid service with a free amount per month.
--
-- The API asks here before every request to that service. The count is kept in the database, because
-- the API forgets everything when it restarts, and a forgotten count would cost real money. It is one
-- count for the whole installation, because there is one account at the service.

create table private.voice_usage (
  month date primary key,
  characters bigint not null check (characters >= 0)
);
comment on table private.voice_usage is
  'Characters sent to the voice service. Months begin when the service bills them, in Pacific time.';

create table private.spoken_parts (
  entry_id uuid not null references public.meeting_entries (id) on delete cascade,
  part smallint not null check (part between 0 and 200),
  times smallint not null,
  primary key (entry_id, part)
);
comment on table private.spoken_parts is
  'How often a part of an answer was turned into sound, so that nobody can repeat it without end.';

alter table private.voice_usage enable row level security;
alter table private.spoken_parts enable row level security;
revoke all on private.voice_usage, private.spoken_parts from public;

-- What an agent said, for somebody who takes part in the meeting. Null when there is no such entry, or
-- it is older than 15 minutes: only new answers are read aloud.
create function private.read_spoken_entry(
  target_organization uuid, target_meeting uuid, target_entry uuid
)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('body', e.body, 'language', m.language)
  from public.meeting_entries e
  join public.meetings m on m.id = e.meeting_id and m.organization_id = e.organization_id
  where e.id = target_entry and m.id = target_meeting and m.organization_id = target_organization
    and e.from_agent and e.created_at > now() - interval '15 minutes'
    and private.has_role(
      target_organization, array['owner', 'admin', 'member']::public.organization_role[]);
$$;

-- Counts a part before it is sent. "used_up" and "repeated" mean that it must not be sent. A part that
-- is counted and then fails stays counted, because the service may have charged it.
create function private.count_spoken_part(
  target_organization uuid, target_meeting uuid, target_entry uuid, target_part integer,
  part_characters integer, monthly_limit bigint
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  this_month date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
begin
  if part_characters < 1
    or private.read_spoken_entry(target_organization, target_meeting, target_entry) is null then
    raise exception 'nothing to read aloud' using errcode = 'P0002';
  end if;
  insert into private.spoken_parts as known (entry_id, part, times)
  values (target_entry, target_part, 1)
  on conflict (entry_id, part) do update set times = known.times + 1 where known.times < 3;
  if not found then
    return 'repeated';
  end if;
  insert into private.voice_usage (month, characters) values (this_month, 0)
  on conflict (month) do nothing;
  -- One statement, so that two requests at once cannot both take the last characters.
  update private.voice_usage set characters = characters + part_characters
  where month = this_month and characters + part_characters <= monthly_limit;
  return case when found then 'counted' else 'used_up' end;
end;
$$;

revoke all on all functions in schema private from public;
grant execute on function
  private.read_spoken_entry(uuid, uuid, uuid),
  private.count_spoken_part(uuid, uuid, uuid, integer, integer, bigint)
to authenticated;
