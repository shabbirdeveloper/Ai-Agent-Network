import { z } from 'zod';

export const dependencyStatusSchema = z.enum(['ok', 'unavailable', 'not_configured']);
export type DependencyStatus = z.infer<typeof dependencyStatusSchema>;

export const readinessSchema = z.object({
  status: z.enum(['ready', 'degraded', 'not_ready']),
  service: z.string(),
  checks: z.record(z.string(), dependencyStatusSchema),
});
export type Readiness = z.infer<typeof readinessSchema>;
