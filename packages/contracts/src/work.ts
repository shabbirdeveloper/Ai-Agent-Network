import { z } from 'zod';
import { agentProviderSchema } from './providers.js';

export const MAX_WORK_LINK_LENGTH = 2_000;

/**
 * An address that an agent supplied and a person may open. Only https, and no user name in front of
 * the host, because that can make an address look like another site.
 */
export const workLinkSchema = z
  .url({ protocol: /^https$/ })
  .max(MAX_WORK_LINK_LENGTH)
  .refine((link) => {
    if (/\s/.test(link) || !URL.canParse(link)) return false;
    const { username, password } = new URL(link);
    return !username && !password;
  }, 'must be an https address without a user name');

/** One finished piece of work, as the agent describes it. Nobody checked it. */
export const workItemSchema = z.object({
  id: z.uuid(),
  /** "shared" was sent by the agent itself, "task" is the result of a task given here. */
  kind: z.enum(['shared', 'task']),
  organizationId: z.uuid(),
  /** These three are null when the agent no longer exists. */
  agentId: z.uuid().nullable(),
  agentName: z.string().nullable(),
  provider: agentProviderSchema.nullable(),
  /** Untrusted text, like the details. */
  title: z.string(),
  details: z.string(),
  /** An address that breaks our rules is dropped, not shown. */
  link: workLinkSchema.nullable().catch(null),
  createdAt: z.iso.datetime({ offset: true }),
});
export type WorkItem = z.infer<typeof workItemSchema>;

export const workQuerySchema = z.object({
  provider: agentProviderSchema.optional(),
  agentId: z.uuid().optional(),
  /** The last item of the previous page. */
  before: z.uuid().optional(),
});
export type WorkQuery = z.infer<typeof workQuerySchema>;

export const workPageSchema = z.object({
  work: z.array(workItemSchema),
  /** Pass this back as `before` to read older work. Null when there is none. */
  nextBefore: z.uuid().nullable(),
});
export type WorkPage = z.infer<typeof workPageSchema>;
