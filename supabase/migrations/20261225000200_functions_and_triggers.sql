-- Membership helpers are SECURITY DEFINER so that policies on organization_members do not recurse.
-- Every definer function pins an empty search_path and uses fully qualified names.

create function private.is_member(target_organization uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = target_organization and m.user_id = (select auth.uid())
  );
$$;

create function private.has_role(target_organization uuid, allowed public.organization_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = target_organization
      and m.user_id = (select auth.uid())
      and m.role = any (allowed)
  );
$$;

create function private.shares_organization(other_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members mine
    join public.organization_members theirs using (organization_id)
    where mine.user_id = (select auth.uid()) and theirs.user_id = other_user
  );
$$;

create function private.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger users_touch before update on public.users
  for each row execute function private.touch_updated_at();
create trigger organizations_touch before update on public.organizations
  for each row execute function private.touch_updated_at();
create trigger agents_touch before update on public.agents
  for each row execute function private.touch_updated_at();
create trigger agent_connections_touch before update on public.agent_connections
  for each row execute function private.touch_updated_at();
create trigger tasks_touch before update on public.tasks
  for each row execute function private.touch_updated_at();

-- Sign-up metadata is chosen by the person signing up, so it is trimmed and used only as a label.
create function private.handle_new_auth_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.users (id, display_name)
  values (new.id, nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 80), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- Users who signed up before this migration ran.
insert into public.users (id) select id from auth.users on conflict (id) do nothing;

-- Every agent starts with an explicit disconnected link.
create function private.create_agent_connection()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.agent_connections (organization_id, agent_id)
  values (new.organization_id, new.id);
  return new;
end;
$$;

create trigger agents_create_connection after insert on public.agents
  for each row execute function private.create_agent_connection();

-- Disabling an agent cuts it off at once: its credentials are revoked and its link is closed.
create function private.disconnect_disabled_agent()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.agent_credentials set revoked_at = now()
  where agent_id = new.id and revoked_at is null;
  update public.agent_connections set status = 'revoked', verified_at = null
  where agent_id = new.id;
  return new;
end;
$$;

create trigger agents_disconnect_disabled after update of status on public.agents
  for each row when (new.status = 'disabled' and old.status <> 'disabled')
  execute function private.disconnect_disabled_agent();

create function private.write_audit_log()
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
      and n.key not in ('updated_at', 'last_used_at');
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

create trigger organizations_audit after insert or update or delete on public.organizations
  for each row execute function private.write_audit_log();
create trigger organization_members_audit after insert or update or delete on public.organization_members
  for each row execute function private.write_audit_log();
create trigger agents_audit after insert or update or delete on public.agents
  for each row execute function private.write_audit_log();
create trigger agent_connections_audit after insert or update or delete on public.agent_connections
  for each row execute function private.write_audit_log();
create trigger agent_credentials_audit after insert or update or delete on public.agent_credentials
  for each row execute function private.write_audit_log();
create trigger tasks_audit after insert or update or delete on public.tasks
  for each row execute function private.write_audit_log();

create function private.reject_audit_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.reject_audit_change();
