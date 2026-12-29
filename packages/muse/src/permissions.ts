import {
  AGENT_TOOLS,
  REQUIRED_SCOPE,
  type AgentProvider,
  type AgentScope,
  type AgentToolName,
} from '@platform/contracts';
import { z } from 'zod';

export const MUSE_PROVIDER = 'meta_muse' satisfies AgentProvider;

/** The tools a guided Muse connection can be given. Everything else stays out of reach. */
export const MUSE_TOOLS = [
  'ping',
  'get_agent_profile',
  'report_status',
  'read_messages',
  'send_message',
  'get_tasks',
  'update_task_status',
  'submit_result',
  'share_work',
  'wait_for_turn',
  'speak_in_meeting',
] as const satisfies readonly AgentToolName[];

/** Part of every Muse connection: signing in, and the ping that verifies it. */
export const MUSE_ALWAYS = [REQUIRED_SCOPE, 'mcp:ping'] as const satisfies readonly AgentScope[];

const always: readonly AgentScope[] = MUSE_ALWAYS;

/** What the owner decides about. Nothing here is granted without being ticked. */
export const MUSE_CHOICES: readonly AgentScope[] = [
  ...new Set(MUSE_TOOLS.map((tool): AgentScope => AGENT_TOOLS[tool])),
].filter((scope) => !always.includes(scope));

const choiceSchema = z.enum(MUSE_CHOICES);

/** Null keeps the permissions of the current credential. */
export const issueMuseCredentialSchema = z.strictObject({
  choices: z.array(choiceSchema).max(MUSE_CHOICES.length).nullable(),
  expiresInDays: z.int().min(1).max(90),
});
export type IssueMuseCredentialInput = z.infer<typeof issueMuseCredentialSchema>;

export const museScopes = (choices: readonly AgentScope[]): AgentScope[] => [
  ...new Set<AgentScope>([...MUSE_ALWAYS, ...choices]),
];
