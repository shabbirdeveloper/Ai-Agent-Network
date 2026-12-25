import { z } from 'zod';
import { agentProviderSchema } from './providers.js';

export const connectionStatusSchema = z.enum([
  'disconnected',
  'pending',
  'connected',
  'error',
  'revoked',
]);
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

export const agentConnectionSchema = z.object({
  agentId: z.uuid(),
  agentName: z.string(),
  organizationId: z.uuid(),
  organizationName: z.string(),
  /** The caller may connect and disconnect this agent. */
  canManage: z.boolean(),
  provider: agentProviderSchema,
  status: connectionStatusSchema,
  verifiedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Untrusted name of the app that signed in, or null when none has. */
  clientName: z.string().nullable(),
  /** False when the app that signed in could not be tied to the agent's provider. */
  providerConfirmed: z.boolean(),
});
export type AgentConnection = z.infer<typeof agentConnectionSchema>;

/**
 * The only rule for showing an agent as connected: the stored status says so and there is a
 * recorded, successful verification. Everything else is presented as disconnected.
 */
export function isVerifiedConnection(
  connection: Pick<AgentConnection, 'status' | 'verifiedAt'> | null | undefined,
): boolean {
  return connection?.status === 'connected' && connection.verifiedAt !== null;
}

/**
 * Whether the provider's own service is connected. A verified sign-in by some other client, such as
 * a local test tool, does not count.
 */
export function isProviderConnected(
  connection: Pick<AgentConnection, 'status' | 'verifiedAt' | 'providerConfirmed'>,
): boolean {
  return isVerifiedConnection(connection) && connection.providerConfirmed;
}
