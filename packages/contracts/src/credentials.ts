import { z } from 'zod';

/**
 * Scopes an agent credential can hold. Add a scope only together with the capability that needs
 * it, so that a credential issued today cannot gain new powers later. The database enforces the
 * same list in `agent_credentials_scopes_known`.
 */
export const AGENT_SCOPES = ['mcp:connect', 'mcp:ping'] as const;
export const agentScopeSchema = z.enum(AGENT_SCOPES);
export type AgentScope = z.infer<typeof agentScopeSchema>;

export const MAX_CREDENTIAL_LIFETIME_DAYS = 90;

export const issueCredentialSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  scopes: z
    .array(agentScopeSchema)
    .min(1)
    .max(AGENT_SCOPES.length)
    .refine((scopes) => new Set(scopes).size === scopes.length, 'Scopes must be unique'),
  expiresInDays: z.int().min(1).max(MAX_CREDENTIAL_LIFETIME_DAYS),
});
export type IssueCredentialInput = z.infer<typeof issueCredentialSchema>;

/** Credential metadata. The secret and its hash are never part of this shape. */
export interface AgentCredentialSummary {
  id: string;
  agentId: string;
  name: string;
  keyId: string;
  scopes: AgentScope[];
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}
