-- Privileged operations and the two service roles.
--
-- platform_api   used by the API server. It has no table access of its own. For each request it
--                switches to "authenticated" with the caller's verified claims, so RLS applies.
-- agent_gateway  used by the MCP server. It can run one function and read no tables.
--
-- Both are created without LOGIN. Enable login and set passwords out of band, never in a migration.

create function private.create_organization(organization_name text, organization_slug text)
returns public.organizations
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  created public.organizations;
begin
  if caller is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  insert into public.organizations (name, slug, created_by)
  values (organization_name, organization_slug, caller)
  returning * into created;
  insert into public.organization_members (organization_id, user_id, role)
  values (created.id, caller, 'owner');
  return created;
end;
$$;

create function private.issue_agent_credential(
  target_organization uuid,
  target_agent uuid,
  credential_name text,
  credential_key_id text,
  credential_secret_hash text,
  credential_scopes text[],
  credential_expires_at timestamptz
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  credential_id uuid;
begin
  if not private.has_role(target_organization, array['owner', 'admin']::public.organization_role[]) then
    raise exception 'not allowed to issue credentials' using errcode = '42501';
  end if;
  -- Locks the agent so it cannot be disabled while a credential is being issued for it.
  perform 1 from public.agents a
  where a.id = target_agent and a.organization_id = target_organization and a.status = 'active'
  for share;
  if not found then
    raise exception 'active agent not found' using errcode = 'P0002';
  end if;
  insert into public.agent_credentials
    (organization_id, agent_id, name, key_id, secret_hash, scopes, expires_at, created_by)
  values
    (target_organization, target_agent, credential_name, credential_key_id, credential_secret_hash,
     credential_scopes, credential_expires_at, (select auth.uid()))
  returning id into credential_id;
  return credential_id;
end;
$$;

-- Returns false when the credential does not exist in that organization.
create function private.revoke_agent_credential(target_organization uuid, target_agent uuid, target_credential uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role(target_organization, array['owner', 'admin']::public.organization_role[]) then
    raise exception 'not allowed to revoke credentials' using errcode = '42501';
  end if;
  update public.agent_credentials set revoked_at = coalesce(revoked_at, now())
  where id = target_credential and agent_id = target_agent and organization_id = target_organization;
  return found;
end;
$$;

create function private.authenticate_agent(presented_key_id text, presented_secret_hash text)
returns table (
  credential_id uuid, agent_id uuid, organization_id uuid, scopes text[], expires_at timestamptz
)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
    select c.id, c.agent_id, c.organization_id, c.scopes, c.expires_at
    from public.agent_credentials c
    join public.agents a on a.id = c.agent_id and a.organization_id = c.organization_id
    where c.key_id = presented_key_id
      and c.secret_hash = presented_secret_hash
      and c.revoked_at is null
      and c.expires_at > now()
      and a.status = 'active';
  if found then
    -- Written at most once a minute so that busy agents do not cause constant row churn.
    update public.agent_credentials c set last_used_at = now()
    where c.key_id = presented_key_id
      and (c.last_used_at is null or c.last_used_at < now() - interval '1 minute');
  end if;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'platform_api') then
    create role platform_api nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'agent_gateway') then
    create role agent_gateway nologin noinherit;
  end if;
end;
$$;
grant authenticated to platform_api;

revoke all on schema private from public;
revoke all on all functions in schema private from public;

grant usage on schema private to authenticated;
grant execute on function
  private.is_member(uuid),
  private.has_role(uuid, public.organization_role[]),
  private.shares_organization(uuid),
  private.create_organization(text, text),
  private.issue_agent_credential(uuid, uuid, text, text, text, text[], timestamptz),
  private.revoke_agent_credential(uuid, uuid, uuid)
to authenticated;

grant usage on schema private to agent_gateway;
grant execute on function private.authenticate_agent(text, text) to agent_gateway;
