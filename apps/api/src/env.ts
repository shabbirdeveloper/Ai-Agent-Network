import {
  appEnvironmentSchema,
  logLevel,
  parseEnvironment,
  pemCertificate,
  port,
  postgresUrlForRole,
  serviceOrigin,
  trustProxyHops,
} from '@platform/config';
import { z } from 'zod';

/** Google gives one million characters a month free for these voices. This keeps a distance. */
const FREE_CHARACTERS = 900_000;

const schema = z
  .object({
    APP_ENV: appEnvironmentSchema,
    HOST: z.string().default('127.0.0.1'),
    PORT: port(4000),
    LOG_LEVEL: logLevel,
    TRUST_PROXY_HOPS: trustProxyHops,
    MCP_PUBLIC_URL: serviceOrigin.optional(),
    SUPABASE_URL: serviceOrigin.optional(),
    API_DATABASE_URL: postgresUrlForRole('platform_api').optional(),
    DATABASE_CA_CERT: pemCertificate.optional(),
    GOOGLE_TTS_API_KEY: z
      .string()
      .trim()
      .regex(/^[\w.-]{20,200}$/, { error: 'must be a Google Cloud API key' })
      .optional(),
    VOICE_MONTHLY_CHARACTERS: z.coerce.number().int().min(0).default(FREE_CHARACTERS),
  })
  .superRefine((env, context) => {
    if (env.APP_ENV === 'development') return;
    for (const name of ['MCP_PUBLIC_URL', 'SUPABASE_URL', 'API_DATABASE_URL'] as const) {
      if (env[name] === undefined) {
        context.addIssue({ code: 'custom', path: [name], message: `required in ${env.APP_ENV}` });
      }
    }
  })
  .transform((env) => ({
    ...env,
    MCP_PUBLIC_URL: env.MCP_PUBLIC_URL ?? 'http://localhost:4100',
  }));

export type ApiEnvironment = z.output<typeof schema>;

export const readApiEnvironment = (raw: NodeJS.ProcessEnv): ApiEnvironment =>
  parseEnvironment('api', schema, raw);
