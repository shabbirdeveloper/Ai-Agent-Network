import type { AgentAuthenticator } from '@platform/security';
import { z } from 'zod';

/** Stands in for an agent, because the local credential does not belong to a registered one. */
export const LOCAL_AGENT_ID = '00000000-0000-0000-0000-000000000000';

/** Stored as keyId:secretHash:expiresAt, so the file on disk never holds a usable token. */
export const devCredentialSchema = z
  .string()
  .regex(
    /^[0-9a-f]{12}:[0-9a-f]{64}:\d{13}$/,
    'is malformed, run "pnpm run mcp:dev-credential" again',
  )
  .transform((value) => {
    const [keyId = '', secretHash = '', expiresAt = ''] = value.split(':');
    return { keyId, secretHash, expiresAt: new Date(Number(expiresAt)) };
  });

export type DevCredential = z.output<typeof devCredentialSchema>;

/** Lets one locally generated credential in, for testing without a database. Development only. */
export function createDevAuthenticator(credential: DevCredential): AgentAuthenticator {
  return {
    authenticate: ({ keyId, secretHash }) =>
      Promise.resolve(
        keyId === credential.keyId &&
          secretHash === credential.secretHash &&
          credential.expiresAt > new Date()
          ? {
              credentialId: LOCAL_AGENT_ID,
              agentId: LOCAL_AGENT_ID,
              organizationId: LOCAL_AGENT_ID,
              scopes: ['mcp:connect', 'mcp:ping'],
              expiresAt: credential.expiresAt,
            }
          : null,
      ),
  };
}
