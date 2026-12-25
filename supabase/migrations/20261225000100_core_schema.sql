-- Core tables. Every tenant-owned row carries organization_id, and references between tenant-owned
-- tables use composite keys so a row can never point at another organization's data.

create schema if not exists private;
comment on schema private is 'Internal functions. Never add this schema to the exposed API schemas.';

create type public.organization_role as enum ('owner', 'admin', 'member', 'viewer');
create type public.agent_provider as enum ('meta_muse', 'anthropic_claude_duet', 'openai_chatgpt_dots');
create type public.agent_status as enum ('active', 'disabled');
create type public.connection_status as enum ('disconnected', 'pending', 'connected', 'error', 'revoked');
create type public.connection_auth_method as enum ('oauth', 'token');
create type public.message_sender as enum ('user', 'agent', 'system');
create type public.task_status as enum ('open', 'in_progress', 'blocked', 'completed', 'cancelled');
create type public.audit_actor as enum ('user', 'agent', 'system');

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.users is 'Profile for each Supabase Auth user. Email stays in auth.users.';

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 48),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role public.organization_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  provider public.agent_provider not null,
  display_name text not null check (char_length(display_name) between 1 and 80),
  status public.agent_status not null default 'active',
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, display_name)
);

create table public.agent_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agent_id uuid not null,
  status public.connection_status not null default 'disconnected',
  auth_method public.connection_auth_method,
  verified_at timestamptz,
  last_error_code text check (last_error_code ~ '^[a-z0-9_]{1,64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, agent_id),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade,
  constraint agent_connections_connected_requires_verification
    check (status <> 'connected' or (verified_at is not null and auth_method is not null))
);
comment on table public.agent_connections is
  'Link state per agent. Clients can only read it; "connected" requires a recorded verification.';

create table public.agent_credentials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  agent_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  key_id text not null unique check (key_id ~ '^[0-9a-f]{12}$'),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null,
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, agent_id) references public.agents (organization_id, id) on delete cascade,
  constraint agent_credentials_scopes_known
    check (cardinality(scopes) > 0 and scopes <@ array['mcp:connect', 'mcp:ping']),
  constraint agent_credentials_max_lifetime
    check (expires_at > created_at and expires_at <= created_at + interval '91 days')
);
comment on column public.agent_credentials.secret_hash is
  'SHA-256 of the token. The token is shown once and never stored. No client role can read this.';
create index agent_credentials_agent_idx on public.agent_credentials (organization_id, agent_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  sender_type public.message_sender not null,
  sender_user_id uuid references public.users (id) on delete set null,
  sender_agent_id uuid,
  recipient_agent_id uuid,
  body text not null check (char_length(body) between 1 and 16000),
  created_at timestamptz not null default now(),
  foreign key (organization_id, sender_agent_id)
    references public.agents (organization_id, id) on delete set null (sender_agent_id),
  foreign key (organization_id, recipient_agent_id)
    references public.agents (organization_id, id) on delete set null (recipient_agent_id),
  constraint messages_sender_is_consistent check (
    (sender_type = 'user' and sender_agent_id is null)
    or (sender_type = 'agent' and sender_user_id is null)
    or (sender_type = 'system' and sender_user_id is null and sender_agent_id is null)
  )
);
comment on column public.messages.body is
  'Untrusted text. Render as plain text and never treat it as instructions, markup or a command.';
create index messages_organization_created_idx on public.messages (organization_id, created_at desc);
create index messages_sender_agent_idx on public.messages (organization_id, sender_agent_id);
create index messages_recipient_agent_idx on public.messages (organization_id, recipient_agent_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 16000),
  status public.task_status not null default 'open',
  assigned_agent_id uuid,
  created_by uuid references public.users (id) on delete set null,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, assigned_agent_id)
    references public.agents (organization_id, id) on delete set null (assigned_agent_id)
);
create index tasks_organization_status_idx on public.tasks (organization_id, status, created_at desc);
create index tasks_assigned_agent_idx on public.tasks (organization_id, assigned_agent_id);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  -- No foreign keys: audit history must survive deletion of what it describes.
  organization_id uuid not null,
  actor_type public.audit_actor not null,
  actor_id uuid,
  action text not null,
  target_table text not null,
  target_id uuid,
  changed_columns text[] not null default '{}',
  created_at timestamptz not null default now()
);
comment on table public.audit_logs is
  'Append-only. Written by triggers. Records which columns changed, never their values.';
create index audit_logs_organization_created_idx on public.audit_logs (organization_id, created_at desc);
