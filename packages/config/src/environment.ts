import { z } from 'zod';

export const appEnvironmentSchema = z.enum(['development', 'preview', 'production']);
export type AppEnvironment = z.infer<typeof appEnvironmentSchema>;

type RawEnvironment = Readonly<Record<string, string | undefined>>;

/** Lists the variables that are wrong without echoing their values, which may be secrets. */
export class EnvironmentError extends Error {
  constructor(
    service: string,
    readonly issues: readonly string[],
  ) {
    super(
      `Invalid environment for ${service}:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'EnvironmentError';
  }
}

/**
 * Resolves the deployment environment. A missing APP_ENV means production, so forgetting to set it
 * turns every protection on.
 */
export function resolveAppEnvironment(raw: RawEnvironment): AppEnvironment {
  const value = raw.APP_ENV?.trim();
  if (!value) return 'production';
  const parsed = appEnvironmentSchema.safeParse(value);
  if (!parsed.success) {
    throw new EnvironmentError('application', [
      'APP_ENV: must be development, preview or production',
    ]);
  }
  return parsed.data;
}

/** Validates variables against a schema. Blank values count as missing. */
export function parseEnvironment<T extends z.ZodType>(
  service: string,
  schema: T,
  raw: RawEnvironment,
): z.output<T> {
  const present = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== undefined && value.trim() !== ''),
  );
  const result = schema.safeParse({ ...present, APP_ENV: resolveAppEnvironment(raw) });
  if (!result.success) {
    throw new EnvironmentError(
      service,
      result.error.issues.map(
        (issue) => `${issue.path.map(String).join('.') || 'environment'}: ${issue.message}`,
      ),
    );
  }
  return result.data;
}
