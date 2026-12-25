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

const schema = z
  .object({
    APP_ENV: appEnvironmentSchema,
    HOST: z.string().default('127.0.0.1'),
    PORT: port(4000),
    LOG_LEVEL: logLevel,
    TRUST_PROXY_HOPS: trustProxyHops,
    MCP_PUBLIC_URL: serviceOrigin.optional(),
    WEB_PUBLIC_URL: serviceOrigin.optional(),
    SUPABASE_URL: serviceOrigin.optional(),
    API_DATABASE_URL: postgresUrlForRole('platform_api').optional(),
    DATABASE_CA_CERT: pemCertificate.optional(),
  })
  .superRefine((env, context) => {
    if (env.APP_ENV === 'development') return;
    for (const name of [
      'MCP_PUBLIC_URL',
      'WEB_PUBLIC_URL',
      'SUPABASE_URL',
      'API_DATABASE_URL',
    ] as const) {
      if (env[name] === undefined) {
        context.addIssue({ code: 'custom', path: [name], message: `required in ${env.APP_ENV}` });
      }
    }
  })
  .transform((env) => ({
    ...env,
    MCP_PUBLIC_URL: env.MCP_PUBLIC_URL ?? 'http://localhost:4100',
    WEB_PUBLIC_URL: env.WEB_PUBLIC_URL ?? 'http://localhost:3000',
  }));

export type ApiEnvironment = z.output<typeof schema>;

export const readApiEnvironment = (raw: NodeJS.ProcessEnv): ApiEnvironment =>
  parseEnvironment('api', schema, raw);
