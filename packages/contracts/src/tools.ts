import { z } from 'zod';
import type { AgentScope } from './credentials.js';

/**
 * Every MCP tool and the one permission it needs. The database holds the same list in
 * private.tool_scope and decides; this copy decides what is listed to a client.
 */
export const AGENT_TOOLS = {
  ping: 'mcp:ping',
  get_agent_profile: 'agent:profile:read',
  report_status: 'status:write',
  list_agents: 'agents:discover',
  send_message: 'messages:send',
  read_messages: 'messages:read',
  get_tasks: 'tasks:read',
  assign_task: 'tasks:assign',
  update_task_status: 'tasks:update',
  submit_result: 'results:submit',
  share_work: 'results:submit',
  get_context: 'context:read',
  request_approval: 'approvals:request',
  wait_for_turn: 'meetings:join',
  speak_in_meeting: 'meetings:join',
} as const satisfies Record<string, AgentScope>;

export type AgentToolName = keyof typeof AGENT_TOOLS;
export const AGENT_TOOL_NAMES = Object.keys(AGENT_TOOLS) as AgentToolName[];

export const isAgentToolName = (name: unknown): name is AgentToolName =>
  typeof name === 'string' && Object.hasOwn(AGENT_TOOLS, name);

const timestamp = z.iso.datetime({ offset: true });

/** One recorded tool call. Arguments and results are not stored, so they are not here. */
export const toolActivitySchema = z.object({
  id: z.uuid(),
  tool: z.string(),
  outcome: z.enum(['running', 'succeeded', 'failed']),
  errorCode: z.string().nullable(),
  authMethod: z.enum(['oauth', 'token']),
  replayed: z.boolean(),
  durationMs: z.int().nullable(),
  createdAt: timestamp,
});
export type ToolActivity = z.infer<typeof toolActivitySchema>;

export const securityEventKindSchema = z.enum([
  'bad_secret',
  'credential_expired',
  'credential_revoked',
  'wrong_audience',
  'code_reuse',
  'refresh_reuse',
  'tool_not_permitted',
  'rate_limited',
]);
export type SecurityEventKind = z.infer<typeof securityEventKindSchema>;

/** Failures of one kind within one hour. */
export const securityEventSchema = z.object({
  id: z.uuid(),
  kind: securityEventKindSchema,
  detail: z.string().nullable(),
  occurrences: z.int(),
  firstSeenAt: timestamp,
  lastSeenAt: timestamp,
});
export type SecurityEvent = z.infer<typeof securityEventSchema>;

export const approvalRequestSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  agentId: z.uuid(),
  agentName: z.string(),
  /** Untrusted text from the agent. */
  title: z.string(),
  details: z.string().nullable(),
  status: z.enum(['pending', 'approved', 'denied', 'expired']),
  canDecide: z.boolean(),
  createdAt: timestamp,
  expiresAt: timestamp,
  decidedAt: timestamp.nullable(),
});
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>;

export const decideApprovalSchema = z.strictObject({ decision: z.enum(['approve', 'deny']) });
