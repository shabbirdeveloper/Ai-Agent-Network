import {
  linkState,
  type AgentLink,
  type AgentProvider,
  type AgentScope,
  type ApprovalRequest,
  type ConnectionStep,
  type SecurityEvent,
  type SecurityEventKind,
  type ToolActivity,
} from '@platform/contracts';
import type { CredentialOwner } from './credentials.js';
import type { Queryable } from './database.js';

const iso = (date: Date | null) => date?.toISOString() ?? null;

/** Every agent the current user can see, with its state worked out at the time of asking. */
export async function listAgentLinks(tx: Queryable): Promise<AgentLink[]> {
  const { rows } = await tx.query<{
    agent_id: string;
    display_name: string;
    provider: AgentProvider;
    organization_id: string;
    organization_name: string;
    can_manage: boolean;
    disabled: boolean;
    has_live_access: boolean;
    scopes: AgentScope[];
    verified_at: Date | null;
    last_success_at: Date | null;
    last_success_tool: string | null;
    last_failure_at: Date | null;
    last_failure_kind: SecurityEventKind | null;
    revoked_at: Date | null;
    expired_at: Date | null;
    ping_verified_at: Date | null;
    client_name: string | null;
    state: 'idle' | 'working' | 'blocked' | null;
    note: string | null;
    reported_at: Date | null;
    now: Date;
  }>(
    `select f.*, a.display_name, a.provider, o.name as organization_name,
            private.has_role(o.id, array['owner', 'admin']::public.organization_role[]) as can_manage,
            s.state, s.note, s.reported_at, now() as now
     from private.agent_link_facts() f
     join public.agents a on a.id = f.agent_id
     join public.organizations o on o.id = f.organization_id
     left join public.agent_status_reports s on s.agent_id = f.agent_id
     order by a.created_at, a.id
     limit 200`,
  );
  return rows.map((row) => ({
    agentId: row.agent_id,
    agentName: row.display_name,
    provider: row.provider,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    canManage: row.can_manage,
    state: linkState(
      {
        disabled: row.disabled,
        hasLiveAccess: row.has_live_access,
        verifiedAt: row.verified_at,
        lastSuccessAt: row.last_success_at,
        lastFailureAt: row.last_failure_at,
        revokedAt: row.revoked_at,
        expiredAt: row.expired_at,
      },
      row.now,
    ),
    scopes: row.scopes,
    verifiedAt: iso(row.verified_at),
    pingVerifiedAt: iso(row.ping_verified_at),
    clientName: row.client_name,
    lastSuccess:
      row.last_success_at && row.last_success_tool
        ? { tool: row.last_success_tool, at: row.last_success_at.toISOString() }
        : null,
    lastFailure:
      row.last_failure_at && row.last_failure_kind
        ? { kind: row.last_failure_kind, at: row.last_failure_at.toISOString() }
        : null,
    reportedStatus:
      row.state && row.reported_at
        ? { state: row.state, note: row.note, reportedAt: row.reported_at.toISOString() }
        : null,
  }));
}

/** Tool calls of one agent, newest first. Empty for anyone who is not an owner or admin. */
export async function listToolActivity(
  tx: Queryable,
  owner: CredentialOwner,
  before: string | null,
  limit = 25,
): Promise<{ activity: ToolActivity[]; nextBefore: string | null }> {
  const { rows } = await tx.query<{
    id: string;
    tool: string;
    outcome: ToolActivity['outcome'];
    error_code: string | null;
    auth_method: ToolActivity['authMethod'];
    replayed: boolean;
    duration_ms: number | null;
    created_at: Date;
  }>(
    `select id, tool, outcome, error_code, auth_method, replayed, duration_ms, created_at
     from public.tool_invocations i
     where organization_id = $1 and agent_id = $2
       and ($3::uuid is null or (created_at, id) < (
         select b.created_at, b.id from public.tool_invocations b
         where b.id = $3 and b.organization_id = $1 and b.agent_id = $2))
     order by created_at desc, id desc
     limit $4`,
    [owner.organizationId, owner.agentId, before, limit + 1],
  );
  const page = rows.slice(0, limit);
  return {
    activity: page.map((row) => ({
      id: row.id,
      tool: row.tool,
      outcome: row.outcome,
      errorCode: row.error_code,
      authMethod: row.auth_method,
      replayed: row.replayed,
      durationMs: row.duration_ms,
      createdAt: row.created_at.toISOString(),
    })),
    nextBefore: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}

/** Protocol steps that clients reached for one agent, latest first. */
export async function listConnectionSteps(
  tx: Queryable,
  owner: CredentialOwner,
): Promise<ConnectionStep[]> {
  const { rows } = await tx.query<{
    credential_id: string;
    step: ConnectionStep['step'];
    client_name: string | null;
    client_version: string | null;
    protocol_version: string | null;
    occurrences: number;
    first_at: Date;
    last_at: Date;
  }>(
    `select credential_id, step, client_name, client_version, protocol_version, occurrences,
            first_at, last_at
     from public.connection_steps
     where organization_id = $1 and agent_id = $2
     order by last_at desc, step desc limit 50`,
    [owner.organizationId, owner.agentId],
  );
  return rows.map((row) => ({
    credentialId: row.credential_id,
    step: row.step,
    clientName: row.client_name,
    clientVersion: row.client_version,
    protocolVersion: row.protocol_version,
    occurrences: row.occurrences,
    firstAt: row.first_at.toISOString(),
    lastAt: row.last_at.toISOString(),
  }));
}

/** Failed sign-ins and refused calls of one agent, newest first. */
export async function listSecurityEvents(
  tx: Queryable,
  owner: CredentialOwner,
): Promise<SecurityEvent[]> {
  const { rows } = await tx.query<{
    id: string;
    kind: SecurityEventKind;
    detail: string | null;
    occurrences: number;
    first_seen_at: Date;
    last_seen_at: Date;
  }>(
    `select id, kind, detail, occurrences, first_seen_at, last_seen_at
     from public.security_events
     where organization_id = $1 and agent_id = $2
     order by last_seen_at desc, id limit 50`,
    [owner.organizationId, owner.agentId],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    detail: row.detail,
    occurrences: row.occurrences,
    firstSeenAt: row.first_seen_at.toISOString(),
    lastSeenAt: row.last_seen_at.toISOString(),
  }));
}

/** Requests in the user's organizations: those still waiting first, then the latest decisions. */
export async function listApprovalRequests(tx: Queryable): Promise<ApprovalRequest[]> {
  const { rows } = await tx.query<{
    id: string;
    organization_id: string;
    agent_id: string;
    agent_name: string;
    title: string;
    details: string | null;
    status: ApprovalRequest['status'];
    can_decide: boolean;
    created_at: Date;
    expires_at: Date;
    decided_at: Date | null;
  }>(
    `select r.id, r.organization_id, r.agent_id, a.display_name as agent_name, r.title, r.details,
            case when r.status = 'pending' and r.expires_at <= now() then 'expired'
                 else r.status::text end as status,
            private.has_role(r.organization_id, array['owner', 'admin']::public.organization_role[])
              as can_decide,
            r.created_at, r.expires_at, r.decided_at
     from public.approval_requests r
     join public.agents a on a.id = r.agent_id and a.organization_id = r.organization_id
     order by (r.status = 'pending' and r.expires_at > now()) desc, r.created_at desc, r.id
     limit 100`,
  );
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    agentId: row.agent_id,
    agentName: row.agent_name,
    title: row.title,
    details: row.details,
    status: row.status,
    canDecide: row.can_decide,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    decidedAt: iso(row.decided_at),
  }));
}

/** Throws with SQLSTATE 42501 for anyone who is not an owner or admin. */
export async function decideApprovalRequest(
  tx: Queryable,
  organizationId: string,
  requestId: string,
  approve: boolean,
): Promise<'decided' | 'closed' | 'not_found'> {
  const { rows } = await tx.query<{ result: 'decided' | 'closed' | 'not_found' }>(
    'select private.decide_approval_request($1, $2, $3) as result',
    [organizationId, requestId, approve],
  );
  const [row] = rows;
  if (!row) throw new Error('decide_approval_request returned no row');
  return row.result;
}
