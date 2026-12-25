import type {
  Agent,
  AgentConnection,
  AgentProvider,
  ConnectionStatus,
  CreateAgentInput,
} from '@platform/contracts';
import type { Queryable } from './database.js';

interface AgentRow {
  id: string;
  organization_id: string;
  provider: AgentProvider;
  display_name: string;
  status: Agent['status'];
  created_at: Date;
}

const AGENT_COLUMNS = 'id, organization_id, provider, display_name, status, created_at';

const toAgent = (row: AgentRow): Agent => ({
  id: row.id,
  organizationId: row.organization_id,
  provider: row.provider,
  displayName: row.display_name,
  status: row.status,
  createdAt: row.created_at.toISOString(),
});

export async function listAgents(tx: Queryable, organizationId: string): Promise<Agent[]> {
  const { rows } = await tx.query<AgentRow>(
    `select ${AGENT_COLUMNS} from public.agents
     where organization_id = $1 order by created_at, id limit 200`,
    [organizationId],
  );
  return rows.map(toAgent);
}

export async function createAgent(
  tx: Queryable,
  organizationId: string,
  userId: string,
  input: CreateAgentInput,
): Promise<Agent> {
  const { rows } = await tx.query<AgentRow>(
    `insert into public.agents (organization_id, provider, display_name, created_by)
     values ($1, $2, $3, $4) returning ${AGENT_COLUMNS}`,
    [organizationId, input.provider, input.displayName, userId],
  );
  const [row] = rows;
  if (!row) throw new Error('insert returned no agent');
  return toAgent(row);
}

/** Returns null when the agent does not exist or the caller may not change it. */
export async function renameAgent(
  tx: Queryable,
  organizationId: string,
  agentId: string,
  displayName: string,
): Promise<Agent | null> {
  const { rows } = await tx.query<AgentRow>(
    `update public.agents set display_name = $3
     where organization_id = $1 and id = $2 returning ${AGENT_COLUMNS}`,
    [organizationId, agentId, displayName],
  );
  return rows[0] ? toAgent(rows[0]) : null;
}

/** Whether the agent exists, is visible to the caller and belongs to this provider. */
export async function isAgentOf(
  tx: Queryable,
  organizationId: string,
  agentId: string,
  provider: AgentProvider,
): Promise<boolean> {
  const { rows } = await tx.query(
    'select 1 from public.agents where organization_id = $1 and id = $2 and provider = $3',
    [organizationId, agentId, provider],
  );
  return rows.length > 0;
}

/**
 * Ends all access of an agent at once and keeps it registered. False when it does not exist.
 * Throws with SQLSTATE 42501 for non-admins.
 */
export async function disconnectAgent(
  tx: Queryable,
  organizationId: string,
  agentId: string,
): Promise<boolean> {
  const { rows } = await tx.query<{ ended: boolean }>(
    'select private.disconnect_agent($1, $2) as ended',
    [organizationId, agentId],
  );
  return rows[0]?.ended === true;
}

/** Every agent connection the current user can see, across their organizations. */
export async function listConnections(tx: Queryable): Promise<AgentConnection[]> {
  const { rows } = await tx.query<{
    agent_id: string;
    display_name: string;
    provider: AgentProvider;
    status: ConnectionStatus;
    verified_at: Date | null;
    client_name: string | null;
    provider_confirmed: boolean;
    organization_id: string;
    organization_name: string;
    can_manage: boolean;
  }>(
    // A link that has lapsed is reported as disconnected, whatever was stored last.
    `select a.id as agent_id, a.display_name, a.provider,
            case when c.valid_until <= now() then 'disconnected' else c.status end as status,
            c.verified_at, c.client_name, c.provider_confirmed,
            o.id as organization_id, o.name as organization_name,
            private.has_role(o.id, array['owner', 'admin']::public.organization_role[]) as can_manage
     from public.agents a
     join public.agent_connections c on c.organization_id = a.organization_id and c.agent_id = a.id
     join public.organizations o on o.id = a.organization_id
     order by a.created_at, a.id
     limit 200`,
  );
  return rows.map((row) => ({
    agentId: row.agent_id,
    agentName: row.display_name,
    provider: row.provider,
    status: row.status,
    verifiedAt: row.verified_at?.toISOString() ?? null,
    clientName: row.client_name,
    providerConfirmed: row.provider_confirmed,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    canManage: row.can_manage,
  }));
}
