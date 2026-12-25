import type { AgentScope } from '@platform/contracts';
import type { PresentedAgentCredential } from './agent-credentials.js';

/** An authenticated agent. Every agent belongs to exactly one organization. */
export interface AgentPrincipal {
  credentialId: string;
  agentId: string;
  organizationId: string;
  scopes: AgentScope[];
  expiresAt: Date;
}

/**
 * Extension point for agent authentication. Module 00 ships static scoped credentials; an OAuth
 * access-token verifier can implement the same interface without changes to the MCP server.
 */
export interface AgentAuthenticator {
  authenticate(credential: PresentedAgentCredential): Promise<AgentPrincipal | null>;
}
