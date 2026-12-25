import { z } from 'zod';
import { agentScopeSchema } from './credentials.js';
import { agentProviderSchema } from './providers.js';
import { securityEventKindSchema } from './tools.js';

export const LINK_STATES = [
  'registered',
  'pending_verification',
  'verified',
  'recently_active',
  'authentication_failed',
  'expired',
  'revoked',
] as const;
export const linkStateSchema = z.enum(LINK_STATES);
export type LinkState = z.infer<typeof linkStateSchema>;

/** How long after a successful tool call an agent still counts as recently active. */
export const RECENT_ACTIVITY_MINUTES = 15;

export interface LinkFacts {
  disabled: boolean;
  /** A credential or OAuth connection exists that is neither revoked nor expired. */
  hasLiveAccess: boolean;
  /** Last time that live access was accepted by the MCP server. */
  verifiedAt: Date | null;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  revokedAt: Date | null;
  expiredAt: Date | null;
}

const time = (date: Date | null) => date?.getTime() ?? Number.NEGATIVE_INFINITY;

/**
 * Works out an agent's state from recorded facts at a point in time. Nothing is stored, so a state
 * such as "recently active" ends by itself and never means that the agent is online now.
 */
export function linkState(facts: LinkFacts, now: Date): LinkState {
  if (facts.disabled) return 'revoked';
  if (!facts.hasLiveAccess) {
    if (!facts.revokedAt && !facts.expiredAt) return 'registered';
    return time(facts.expiredAt) > time(facts.revokedAt) ? 'expired' : 'revoked';
  }
  if (time(facts.lastFailureAt) > Math.max(time(facts.verifiedAt), time(facts.lastSuccessAt))) {
    return 'authentication_failed';
  }
  if (!facts.verifiedAt) return 'pending_verification';
  return now.getTime() - time(facts.lastSuccessAt) <= RECENT_ACTIVITY_MINUTES * 60_000
    ? 'recently_active'
    : 'verified';
}

/** Test clients in this repository call themselves this, so that the dashboard can say so. */
export const SIMULATED_CLIENT_NAME = 'mock-mcp-client';
export const isSimulatedClient = (clientName: string | null) =>
  clientName?.startsWith(SIMULATED_CLIENT_NAME) ?? false;

const timestamp = z.iso.datetime({ offset: true });

export const CONNECTION_STEPS = ['initialized', 'tools_listed'] as const;
export type ConnectionStepName = (typeof CONNECTION_STEPS)[number];

/** One protocol step that a client reached with one credential. */
export const connectionStepSchema = z.object({
  credentialId: z.uuid(),
  step: z.enum(CONNECTION_STEPS),
  /** Untrusted text supplied by the client. */
  clientName: z.string().nullable(),
  clientVersion: z.string().nullable(),
  protocolVersion: z.string().nullable(),
  occurrences: z.int(),
  firstAt: timestamp,
  lastAt: timestamp,
});
export type ConnectionStep = z.infer<typeof connectionStepSchema>;

export const agentLinkSchema = z.object({
  agentId: z.uuid(),
  agentName: z.string(),
  provider: agentProviderSchema,
  organizationId: z.uuid(),
  organizationName: z.string(),
  canManage: z.boolean(),
  state: linkStateSchema,
  /** Permissions that live access holds right now. */
  scopes: z.array(agentScopeSchema),
  verifiedAt: timestamp.nullable(),
  /** When access that is live now first completed the ping tool. */
  pingVerifiedAt: timestamp.nullable(),
  /** What the client calls itself. Untrusted, and no proof of which product it is. */
  clientName: z.string().nullable(),
  lastSuccess: z.object({ tool: z.string(), at: timestamp }).nullable(),
  lastFailure: z.object({ kind: securityEventKindSchema, at: timestamp }).nullable(),
  /** What the agent says about itself. A claim, not a measurement. */
  reportedStatus: z
    .object({
      state: z.enum(['idle', 'working', 'blocked']),
      note: z.string().nullable(),
      reportedAt: timestamp,
    })
    .nullable(),
});
export type AgentLink = z.infer<typeof agentLinkSchema>;
