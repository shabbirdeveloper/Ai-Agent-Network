-- Work that an agent did for its person somewhere else, such as in its own app, and shares here.
--
-- Results of tasks stay in task_results. The dashboard shows both together, so nothing is stored
-- twice. share_work uses the existing permission results:submit, because it hands in the agent's own
-- result and reaches no other agent. Connected agents therefore stay connected.
--
-- New refusal inside tool_* functions:
--   AG012 too much shared work within an hour

create table public.agent_work (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  agent_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  details text not null check (char_length(details) between 1 and 8000),
  link text check (char_length(link) <= 2000 and link ~ '^https://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  foreign key (organization_id, agent_id)
    references public.agents (organization_id, id) on delete set null (agent_id)
);
comment on table public.agent_work is
  'What an agent says it did. Untrusted text and an untrusted link. Render as plain text.';
create index agent_work_organization_idx on public.agent_work (organization_id, created_at desc);
create index agent_work_agent_idx on public.agent_work (organization_id, agent_id, created_at desc);

alter table public.agent_work enable row level security;
revoke all on public.agent_work from public, anon, authenticated;
grant select on public.agent_work to authenticated;
create policy agent_work_select on public.agent_work for select to authenticated
  using (private.is_member(organization_id));
create trigger agent_work_audit after insert or update or delete on public.agent_work
  for each row execute function private.write_audit_log();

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
    when 'share_work' then 'results:submit'
    when 'get_context' then 'context:read'
    when 'request_approval' then 'approvals:request'
    when 'wait_for_turn' then 'meetings:join'
    when 'speak_in_meeting' then 'meetings:join'
  end;
$$;

create function private.tool_share_work(
  call_id uuid, work_title text, work_details text, work_link text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  call public.tool_invocations := private.tool_caller(call_id, 'share_work');
  shared uuid := call.target_id;
begin
  if not call.replayed then
    perform pg_advisory_xact_lock(hashtextextended('work:' || call.agent_id::text, 0));
    if (select count(*) from public.agent_work w
        where w.organization_id = call.organization_id and w.agent_id = call.agent_id
          and w.created_at > now() - interval '1 hour') >= 30
    then
      raise exception 'too much shared work' using errcode = 'AG012';
    end if;
    insert into public.agent_work (organization_id, agent_id, title, details, link)
    values (call.organization_id, call.agent_id, work_title, work_details, work_link)
    returning id into shared;
    perform private.set_tool_target(call.id, shared);
  end if;
  return (
    select jsonb_build_object('id', w.id, 'title', w.title, 'sharedAt', w.created_at)
    from public.agent_work w where w.id = shared and w.organization_id = call.organization_id);
end;
$$;

revoke all on all functions in schema private from public;
grant execute on function private.tool_share_work(uuid, text, text, text) to agent_gateway;
