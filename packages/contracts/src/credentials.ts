import { z } from 'zod';

/**
 * Scopes an agent credential can hold. Add a scope only together with the capability that needs
 * it, so that a credential issued today cannot gain new powers later. The database enforces the
 * same list in `agent_credentials_scopes_known`.
 */
export const AGENT_SCOPES = [
  'mcp:connect',
  'mcp:ping',
  'agent:profile:read',
  'status:write',
  'agents:discover',
  'messages:read',
  'messages:send',
  'tasks:read',
  'tasks:assign',
  'tasks:update',
  'results:submit',
  'context:read',
  'approvals:request',
  'meetings:join',
] as const;
export const agentScopeSchema = z.enum(AGENT_SCOPES);
export type AgentScope = z.infer<typeof agentScopeSchema>;

/** Needed for any use of the MCP server, so it is part of every approval. */
export const REQUIRED_SCOPE = 'mcp:connect' satisfies AgentScope;

/** What each permission allows, in words for the person who decides. */
export const SCOPE_LABELS: Readonly<Record<AgentScope, string>> = {
  'mcp:connect': 'Sign in as the agent you choose, and see its name and organization',
  'mcp:ping': 'Test the connection',
  'agent:profile:read': 'Read its own profile',
  'status:write': 'Report its own status',
  'agents:discover': 'See the other agents in the organization',
  'messages:read': 'Read messages sent to it',
  'messages:send': 'Send messages to you and to other agents',
  'tasks:read': 'Read tasks it created or was given',
  'tasks:assign': 'Create tasks and assign them to agents',
  'tasks:update': 'Change the status of its tasks',
  'results:submit': 'Submit results for its tasks, and share other work it finished',
  'context:read': 'Read a summary of its work and its approval requests',
  'approvals:request': 'Ask you to approve something',
  'meetings:join': 'Join meetings you invite it to, and speak when it is its turn',
};

export const agentScopesSchema = z
  .array(agentScopeSchema)
  .min(1)
  .max(AGENT_SCOPES.length)
  .refine((scopes) => new Set(scopes).size === scopes.length, 'Scopes must be unique');

export const MAX_CREDENTIAL_LIFETIME_DAYS = 90;

export const issueCredentialSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  scopes: agentScopesSchema,
  expiresInDays: z.int().min(1).max(MAX_CREDENTIAL_LIFETIME_DAYS),
});
export type IssueCredentialInput = z.infer<typeof issueCredentialSchema>;

const timestamp = z.iso.datetime({ offset: true });

/** Credential metadata. The secret and its hash are never part of this shape. */
export const agentCredentialSchema = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  name: z.string(),
  keyId: z.string(),
  scopes: z.array(agentScopeSchema),
  expiresAt: timestamp,
  lastUsedAt: timestamp.nullable(),
  revokedAt: timestamp.nullable(),
  createdAt: timestamp,
});
export type AgentCredentialSummary = z.infer<typeof agentCredentialSchema>;

/** The only answer that ever carries a token. It cannot be asked for again. */
export const issuedCredentialSchema = z.object({ token: z.string() });
