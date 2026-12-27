import { z } from 'zod';
import { agentProviderSchema } from './providers.js';

export const organizationRoleSchema = z.enum(['owner', 'admin', 'member', 'viewer']);
export type OrganizationRole = z.infer<typeof organizationRoleSchema>;

export const createOrganizationSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .min(3)
    .max(48)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens'),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const organizationSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  role: organizationRoleSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export type Organization = z.infer<typeof organizationSchema>;

export const createAgentSchema = z.strictObject({
  provider: agentProviderSchema,
  displayName: z.string().trim().min(1).max(80),
});
export type CreateAgentInput = z.infer<typeof createAgentSchema>;

export const renameAgentSchema = createAgentSchema.pick({ displayName: true });

export interface Agent {
  id: string;
  organizationId: string;
  provider: z.infer<typeof agentProviderSchema>;
  displayName: string;
  status: 'active' | 'disabled';
  createdAt: string;
}
