import { OAuthError, OAuthErrorCode, type OAuthTokenVerifier } from '@modelcontextprotocol/server';
import type { AgentScope } from '@platform/contracts';
import type { AuthenticatedGrantRow } from '@platform/database';
import { parseAgentCredential, type AgentAuthenticator } from '@platform/security';

export interface AccessTokenVerifier {
  authenticate(token: string): Promise<AuthenticatedGrantRow | null>;
}

/**
 * Adapts our authenticators to the SDK's token verifier. Authenticators are tried in order, and a
 * token that none of them accepts is rejected. With no authenticators, everything is rejected.
 */
export function createTokenVerifier(
  authenticators: readonly AgentAuthenticator[],
  oauth: AccessTokenVerifier | null,
): OAuthTokenVerifier {
  return {
    async verifyAccessToken(token) {
      const presented = parseAgentCredential(token);
      if (presented) {
        for (const authenticator of authenticators) {
          const principal = await authenticator.authenticate(presented);
          if (principal) {
            return {
              token,
              clientId: principal.agentId,
              scopes: principal.scopes,
              expiresAt: Math.floor(principal.expiresAt.getTime() / 1000),
              extra: { organizationId: principal.organizationId },
            };
          }
        }
      } else {
        const grant = await oauth?.authenticate(token);
        if (grant) {
          return {
            token,
            clientId: grant.agentId,
            scopes: grant.scopes,
            expiresAt: Math.floor(grant.expiresAt.getTime() / 1000),
            extra: {
              organizationId: grant.organizationId,
              agentName: grant.agentName,
              organizationName: grant.organizationName,
            },
          };
        }
      }
      throw new OAuthError(OAuthErrorCode.InvalidToken, 'The credential is invalid or expired');
    },
  };
}

export const REQUIRED_SCOPE: AgentScope = 'mcp:connect';
