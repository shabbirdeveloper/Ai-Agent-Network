import { workLinkSchema } from '@platform/contracts';
import { z } from 'zod';
import { defineTool, freeText, idempotencyKey, requireCall, timestamp } from './definition.js';

export const shareWork = defineTool({
  name: 'share_work',
  title: 'Share finished work',
  description:
    'Saves work that you did for your user, also work that was never a task here, so that the people of your organization see it on the Work page and on your own page of their dashboard. Use it when your user asks you to send, save or forward your work to the platform or site. Call it once per piece of work, and only for work that is really done. It cannot be changed afterwards. For a task from get_tasks, use submit_result instead.',
  effect: 'write',
  input: z.strictObject({
    title: freeText(200).describe('What you did, in one short line'),
    details: freeText(8_000).describe(
      'The result itself, or a full summary of it, as plain text. Leave out passwords and other secrets.',
    ),
    link: workLinkSchema
      .optional()
      .describe('Optional. An https address where the work can be opened, such as a document.'),
    idempotencyKey,
  }),
  output: z.object({ id: z.uuid(), title: z.string(), sharedAt: timestamp }),
  run: ({ title, details, link }, context) =>
    requireCall(context).run('tool_share_work', title, details, link ?? null),
});
