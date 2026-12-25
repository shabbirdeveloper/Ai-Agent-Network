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
  provider: agentProviderSchema,
  status: connectionStatusSchema,
  verifiedAt: z.iso.datetime({ offset: true }).nullable(),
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
