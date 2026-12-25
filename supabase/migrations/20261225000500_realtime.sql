-- Supabase Realtime applies each subscriber's RLS SELECT policies to these change events.
-- Credentials and audit logs are never published.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.messages, public.tasks, public.agent_connections;
  end if;
end;
$$;
