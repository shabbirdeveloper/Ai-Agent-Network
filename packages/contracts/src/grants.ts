import { z } from 'zod';
import { agentScopeSchema, agentScopesSchema } from './credentials.js';
import { agentProviderSchema } from './providers.js';

/** The raw query string that a client opened the approval page with. The API validates it. */
const query = z.string().max(8_192);

export const checkConnectionRequestSchema = z.strictObject({ query });

export const decideConnectionRequestSchema = z.discriminatedUnion('decision', [
  z.strictObject({
    query,
    decision: z.literal('approve'),
    organizationId: z.uuid(),
    agentId: z.uuid(),
    /** What the person ticked. It decides the grant, not what the client asked for. */
    scopes: agentScopesSchema,
  }),
  z.strictObject({ query, decision: z.literal('deny') }),
]);

export const connectionRequestSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('ask'),
    /** Untrusted text supplied by the client. */
    clientName: z.string(),
    /** Host that vouches for the name, or null when the client only described itself. */
    clientHost: z.string().nullable(),
    redirectHost: z.string(),
    /** The answer goes to a program on the person's own computer. */
    loopback: z.boolean(),
    /** What the client asked for. Nothing is granted because of it. */
    scopes: z.array(agentScopeSchema),
    /** What the person can choose to allow. */
    offeredScopes: z.array(agentScopeSchema),
    agents: z.array(
      z.object({
        id: z.uuid(),
        displayName: z.string(),
        provider: agentProviderSchema,
        organizationId: z.uuid(),
        organizationName: z.string(),
        /** The client's address is one that this agent's provider documents. */
        providerConfirmed: z.boolean(),
      }),
    ),
  }),
  z.object({ outcome: z.literal('error'), message: z.string(), returnTo: z.string().nullable() }),
]);
export type ConnectionRequest = z.infer<typeof connectionRequestSchema>;

export const connectionDecisionSchema = z.object({ redirectTo: z.url() });

/** One approved OAuth client. Hashes are never part of this shape. */
export const agentGrantSchema = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  clientName: z.string(),
  redirectHost: z.string(),
  providerConfirmed: z.boolean(),
  scopes: z.array(agentScopeSchema),
  activatedAt: z.iso.datetime({ offset: true }).nullable(),
  lastUsedAt: z.iso.datetime({ offset: true }).nullable(),
  revokedAt: z.iso.datetime({ offset: true }).nullable(),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type AgentGrant = z.infer<typeof agentGrantSchema>;
