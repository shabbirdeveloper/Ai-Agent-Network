import {
  OAuthError,
  OAuthErrorCode,
  type AuthInfo,
  type OAuthTokenVerifier,
} from '@modelcontextprotocol/server';
import type { AuthenticatedGrantRow } from '@platform/database';
import { hashSecret } from '@platform/oauth';
import { parseAgentCredential, type AgentAuthenticator } from '@platform/security';
import { LOCAL_AGENT_ID } from './dev-credential.js';
import type { ToolCaller } from './tools/runner.js';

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

/** The caller for the tool runner, with the hashes that the database checks for every call. */
export function toolCaller(auth: AuthInfo | undefined): ToolCaller | null {
  if (!auth) return null;
  const presented = parseAgentCredential(auth.token);
  const accessHash = presented ? null : hashSecret('access', auth.token);
  const proof = presented ?? (accessHash ? { keyId: null, secretHash: accessHash } : null);
  return (
    proof && {
      agentId: auth.clientId,
      scopes: auth.scopes,
      proof,
      local: auth.clientId === LOCAL_AGENT_ID,
    }
  );
}
