import { z } from 'zod';

const timestamp = z.iso.datetime({ offset: true });

/** Line breaks and tabs are fine, other control characters are not. */
const text = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/, 'contains control characters');

export const postMessageSchema = z.strictObject({ body: text(8_000) });
export type PostMessageInput = z.infer<typeof postMessageSchema>;

export const createTaskSchema = z.strictObject({
  title: text(200),
  description: text(8_000).nullable(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const TASK_STATUSES = ['open', 'in_progress', 'blocked', 'completed', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** A message to or from one agent. */
export const agentMessageSchema = z.object({
  id: z.uuid(),
  direction: z.enum(['from_agent', 'to_agent']),
  /** The other side: a person's name, another agent's name, or null when neither is known. */
  counterpart: z.string().nullable(),
  /** True when the other side is a person, or the people of the organization. */
  withPeople: z.boolean(),
  /** Untrusted text. */
  body: z.string(),
  createdAt: timestamp,
});
export type AgentMessage = z.infer<typeof agentMessageSchema>;

/** A task that was assigned to one agent, with the result it submitted. */
export const agentTaskSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.enum(TASK_STATUSES),
  createdAt: timestamp,
  updatedAt: timestamp,
  /** Untrusted text from the agent. */
  result: z.object({ body: z.string(), submittedAt: timestamp }).nullable(),
});
export type AgentTask = z.infer<typeof agentTaskSchema>;

export const agentExchangeSchema = z.object({
  messages: z.array(agentMessageSchema),
  tasks: z.array(agentTaskSchema),
  /** Whether the caller's role may write to the agent. */
  canWrite: z.boolean(),
});
export type AgentExchange = z.infer<typeof agentExchangeSchema>;
