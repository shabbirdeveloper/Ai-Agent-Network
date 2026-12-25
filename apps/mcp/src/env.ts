import {
  appEnvironmentSchema,
  commaSeparated,
  logLevel,
  parseEnvironment,
  pemCertificate,
  port,
  postgresUrlForRole,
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
    AGENT_GATEWAY_DATABASE_URL: postgresUrlForRole('agent_gateway').optional(),
    DATABASE_CA_CERT: pemCertificate.optional(),
    MCP_DEV_CREDENTIAL: devCredentialSchema.optional(),
  })
  .superRefine((env, context) => {
    if (env.APP_ENV === 'development') return;
    for (const name of ['MCP_ALLOWED_HOSTS', 'AGENT_GATEWAY_DATABASE_URL'] as const) {
      if (env[name] === undefined) {
        context.addIssue({ code: 'custom', path: [name], message: `required in ${env.APP_ENV}` });
      }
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
  }));

export type McpEnvironment = z.output<typeof schema>;

export const readMcpEnvironment = (raw: NodeJS.ProcessEnv): McpEnvironment =>
  parseEnvironment('mcp', schema, raw);
