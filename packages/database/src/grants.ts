import type { AgentGrant, AgentProvider, AgentScope } from '@platform/contracts';
import type { Database, Queryable } from './database.js';
import type { CredentialOwner } from './credentials.js';

export interface ManageableAgent {
  id: string;
  displayName: string;
  provider: AgentProvider;
  organizationId: string;
  organizationName: string;
}

/** Active agents that the user may connect, which takes the owner or admin role. */
export async function listManageableAgents(
  tx: Queryable,
  userId: string,
): Promise<ManageableAgent[]> {
  const { rows } = await tx.query<ManageableAgent>(
    `select a.id, a.display_name as "displayName", a.provider,
            o.id as "organizationId", o.name as "organizationName"
     from public.agents a
     join public.organizations o on o.id = a.organization_id
     join public.organization_members m on m.organization_id = o.id and m.user_id = $1
     where m.role in ('owner', 'admin') and a.status = 'active'
     order by o.name, a.display_name, a.id
     limit 200`,
    [userId],
  );
  return rows;
}

export interface NewGrant {
  clientId: string;
  clientName: string;
  redirectUri: string;
  providerConfirmed: boolean;
  scopes: AgentScope[];
  resource: string;
  codeHash: string;
  codeChallenge: string;
}

/** Throws with SQLSTATE 42501 for non-admins and P0002 when the agent is not active. */
export async function approveGrant(
  tx: Queryable,
  owner: CredentialOwner,
  grant: NewGrant,
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    'select private.approve_agent_grant($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) as id',
    [
      owner.organizationId,
      owner.agentId,
      grant.clientId,
      grant.clientName,
      grant.redirectUri,
      grant.providerConfirmed,
      grant.scopes,
      grant.resource,
      grant.codeHash,
      grant.codeChallenge,
    ],
  );
  const [row] = rows;
  if (!row) throw new Error('approve_agent_grant returned no id');
  return row.id;
}

/** Grants that a client has used at least once to get tokens, newest first. */
export async function listGrants(tx: Queryable, owner: CredentialOwner): Promise<AgentGrant[]> {
  const { rows } = await tx.query<{
    id: string;
    agent_id: string;
    client_name: string;
    redirect_uri: string;
    provider_confirmed: boolean;
    scopes: AgentScope[];
    activated_at: Date;
    last_used_at: Date | null;
    revoked_at: Date | null;
    expires_at: Date;
  }>(
    `select id, agent_id, client_name, redirect_uri, provider_confirmed, scopes, activated_at,
            last_used_at, revoked_at, expires_at
     from public.agent_grants
     where organization_id = $1 and agent_id = $2 and activated_at is not null
     order by activated_at desc, id limit 50`,
    [owner.organizationId, owner.agentId],
  );
  return rows.map((row) => ({
    id: row.id,
    agentId: row.agent_id,
    clientName: row.client_name,
    redirectHost: new URL(row.redirect_uri).host,
    providerConfirmed: row.provider_confirmed,
    scopes: row.scopes,
    activatedAt: row.activated_at.toISOString(),
    lastUsedAt: row.last_used_at?.toISOString() ?? null,
    revokedAt: row.revoked_at?.toISOString() ?? null,
    expiresAt: row.expires_at.toISOString(),
  }));
}

export async function revokeGrant(
  tx: Queryable,
  owner: CredentialOwner,
  grantId: string,
): Promise<boolean> {
  const { rows } = await tx.query<{ revoked: boolean }>(
    'select private.revoke_agent_grant($1, $2, $3) as revoked',
    [owner.organizationId, owner.agentId, grantId],
  );
  return rows[0]?.revoked === true;
}

// Everything below requires the agent_gateway role.

/** Hashes of the tokens to store if the exchange succeeds. */
export interface NewTokenHashes {
  accessHash: string;
  refreshHash: string;
}

export interface IssuedAccess {
  scopes: AgentScope[];
  expiresAt: Date;
}

export function exchangeCode(
  database: Database,
  presented: {
    codeHash: string;
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    resource: string;
  },
  tokens: NewTokenHashes,
): Promise<IssuedAccess | null> {
  return database.transaction(async (tx) => {
    const { rows } = await tx.query<IssuedAccess>(
      `select scopes, expires_at as "expiresAt"
       from private.exchange_agent_code($1, $2, $3, $4, $5, $6, $7)`,
      [
        presented.codeHash,
        presented.clientId,
        presented.redirectUri,
        presented.codeChallenge,
        presented.resource,
        tokens.accessHash,
        tokens.refreshHash,
      ],
    );
    return rows[0] ?? null;
  });
}

export function refreshGrant(
  database: Database,
  presented: {
    refreshHash: string;
    clientId: string;
    resource: string;
    /** Null keeps the approved scopes. */
    scopes: string[] | null;
  },
  tokens: NewTokenHashes,
): Promise<IssuedAccess | 'scope_exceeded' | null> {
  return database.transaction(async (tx) => {
    const { rows } = await tx.query<IssuedAccess | { scopes: null }>(
      `select scopes, expires_at as "expiresAt"
       from private.refresh_agent_grant($1, $2, $3, $4, $5, $6)`,
      [
        presented.refreshHash,
        presented.clientId,
        presented.resource,
        presented.scopes,
        tokens.accessHash,
        tokens.refreshHash,
      ],
    );
    const [row] = rows;
    if (!row) return null;
    return row.scopes === null ? 'scope_exceeded' : row;
  });
}

/** Ends the grant that a token belongs to. Unknown tokens are ignored, as RFC 7009 asks. */
export async function revokeToken(
  database: Database,
  tokenHash: string,
  clientId: string,
): Promise<void> {
  await database.transaction((tx) =>
    tx.query('select private.revoke_agent_token($1, $2)', [tokenHash, clientId]),
  );
}

export interface AuthenticatedGrantRow {
  credentialId: string;
  agentId: string;
  organizationId: string;
  scopes: AgentScope[];
  expiresAt: Date;
  agentName: string;
  organizationName: string;
}

/** Looks up an access token. The first success also marks the agent's link as connected. */
export function authenticateAccessToken(
  database: Database,
  accessHash: string,
  resource: string,
): Promise<AuthenticatedGrantRow | null> {
  return database.transaction(async (tx) => {
    const { rows } = await tx.query<AuthenticatedGrantRow>(
      `select grant_id as "credentialId", agent_id as "agentId",
              organization_id as "organizationId", scopes, expires_at as "expiresAt",
              agent_name as "agentName", organization_name as "organizationName"
       from private.authenticate_agent_token($1, $2)`,
      [accessHash, resource],
    );
    return rows[0] ?? null;
  });
}
