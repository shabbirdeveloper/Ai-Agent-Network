import type { AgentCredentialSummary, AgentScope } from '@platform/contracts';
import type { Database, Queryable } from './database.js';

export interface CredentialOwner {
  organizationId: string;
  agentId: string;
}

export interface NewCredential {
  name: string;
  keyId: string;
  secretHash: string;
  scopes: AgentScope[];
  expiresAt: Date;
}

/** Throws with SQLSTATE 42501 for non-admins and P0002 when the agent is not active. */
export async function issueCredential(
  tx: Queryable,
  owner: CredentialOwner,
  credential: NewCredential,
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    'select private.issue_agent_credential($1, $2, $3, $4, $5, $6, $7) as id',
    [
      owner.organizationId,
      owner.agentId,
      credential.name,
      credential.keyId,
      credential.secretHash,
      credential.scopes,
      credential.expiresAt,
    ],
  );
  const [row] = rows;
  if (!row) throw new Error('issue_agent_credential returned no id');
  return row.id;
}

/**
 * Issues a credential and ends all others of the agent in one step. Null scopes keep the current
 * ones. Returns null when there are none to keep. Throws like issueCredential.
 */
export async function replaceCredential(
  tx: Queryable,
  owner: CredentialOwner,
  credential: Omit<NewCredential, 'scopes'> & { scopes: AgentScope[] | null },
): Promise<{ id: string; scopes: AgentScope[] } | null> {
  const { rows } = await tx.query<{ id: string; scopes: AgentScope[] }>(
    'select id, scopes from private.replace_agent_credential($1, $2, $3, $4, $5, $6, $7)',
    [
      owner.organizationId,
      owner.agentId,
      credential.name,
      credential.keyId,
      credential.secretHash,
      credential.scopes,
      credential.expiresAt,
    ],
  );
  return rows[0] ?? null;
}

export async function listCredentials(
  tx: Queryable,
  owner: CredentialOwner,
): Promise<AgentCredentialSummary[]> {
  const { rows } = await tx.query<{
    id: string;
    agent_id: string;
    name: string;
    key_id: string;
    scopes: AgentScope[];
    expires_at: Date;
    last_used_at: Date | null;
    revoked_at: Date | null;
    created_at: Date;
  }>(
    `select id, agent_id, name, key_id, scopes, expires_at, last_used_at, revoked_at, created_at
     from public.agent_credentials
     where organization_id = $1 and agent_id = $2
     order by created_at desc, id limit 200`,
    [owner.organizationId, owner.agentId],
  );
  return rows.map((row) => ({
    id: row.id,
    agentId: row.agent_id,
    name: row.name,
    keyId: row.key_id,
    scopes: row.scopes,
    expiresAt: row.expires_at.toISOString(),
    lastUsedAt: row.last_used_at?.toISOString() ?? null,
    revokedAt: row.revoked_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function revokeCredential(
  tx: Queryable,
  owner: CredentialOwner,
  credentialId: string,
): Promise<boolean> {
  const { rows } = await tx.query<{ revoked: boolean }>(
    'select private.revoke_agent_credential($1, $2, $3) as revoked',
    [owner.organizationId, owner.agentId, credentialId],
  );
  return rows[0]?.revoked === true;
}

export interface AuthenticatedAgentRow {
  credentialId: string;
  agentId: string;
  organizationId: string;
  scopes: AgentScope[];
  expiresAt: Date;
}

/** Looks up a presented credential. Requires the agent_gateway role. */
export function authenticateAgent(
  database: Database,
  keyId: string,
  secretHash: string,
): Promise<AuthenticatedAgentRow | null> {
  return database.transaction(async (tx) => {
    const { rows } = await tx.query<AuthenticatedAgentRow>(
      `select credential_id as "credentialId", agent_id as "agentId",
              organization_id as "organizationId", scopes, expires_at as "expiresAt"
       from private.authenticate_agent($1, $2)`,
      [keyId, secretHash],
    );
    return rows[0] ?? null;
  });
}
