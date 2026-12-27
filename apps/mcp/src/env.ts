import {
  appEnvironmentSchema,
  commaSeparated,
  logLevel,
  parseEnvironment,
  pemCertificate,
  port,
  postgresUrlForRole,
  serviceOrigin,
  trustProxyHops,
} from '@platform/config';
import { z } from 'zod';
import { devCredentialSchema } from './dev-credential.js';

const hostName = z
  .string()
  .regex(/^(?:[a-z0-9.-]+|\[::1\])$/i, 'must be host names without scheme, port or wildcard');

const schema = z
  .object({
    APP_ENV: appEnvironmentSchema,
    HOST: z.string().default('127.0.0.1'),
    PORT: port(4100),
    LOG_LEVEL: logLevel,
    TRUST_PROXY_HOPS: trustProxyHops,
    MCP_ALLOWED_HOSTS: commaSeparated.pipe(z.array(hostName).min(1)).optional(),
    MCP_PUBLIC_URL: serviceOrigin.optional(),
    WEB_PUBLIC_URL: serviceOrigin.optional(),
    AGENT_GATEWAY_DATABASE_URL: postgresUrlForRole('agent_gateway').optional(),
    DATABASE_CA_CERT: pemCertificate.optional(),
    MCP_DEV_CREDENTIAL: devCredentialSchema.optional(),
  })
  .superRefine((env, context) => {
    if (env.APP_ENV === 'development') return;
    for (const name of [
      'MCP_ALLOWED_HOSTS',
      'MCP_PUBLIC_URL',
      'WEB_PUBLIC_URL',
      'AGENT_GATEWAY_DATABASE_URL',
    ] as const) {
      if (env[name] === undefined) {
        context.addIssue({ code: 'custom', path: [name], message: `required in ${env.APP_ENV}` });
      }
    }
    if (
      env.MCP_PUBLIC_URL &&
      env.MCP_ALLOWED_HOSTS &&
      !env.MCP_ALLOWED_HOSTS.includes(new URL(env.MCP_PUBLIC_URL).hostname)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['MCP_PUBLIC_URL'],
        message: 'must use a host that is listed in MCP_ALLOWED_HOSTS',
      });
    }
    if (env.MCP_DEV_CREDENTIAL !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['MCP_DEV_CREDENTIAL'],
        message: `must not be set in ${env.APP_ENV}`,
      });
    }
  })
  .transform((env) => ({
    ...env,
    MCP_ALLOWED_HOSTS: env.MCP_ALLOWED_HOSTS ?? ['localhost', '127.0.0.1', '[::1]'],
    MCP_PUBLIC_URL: env.MCP_PUBLIC_URL ?? 'http://localhost:4100',
    WEB_PUBLIC_URL: env.WEB_PUBLIC_URL ?? 'http://localhost:3000',
  }));

export type McpEnvironment = z.output<typeof schema>;

export const readMcpEnvironment = (raw: NodeJS.ProcessEnv): McpEnvironment =>
  parseEnvironment('mcp', schema, raw);
