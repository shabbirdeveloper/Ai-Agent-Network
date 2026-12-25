import { AGENT_SCOPES } from '@platform/contracts';
import { createPostgresDatabase } from '@platform/database';
import { createLogger, startServer } from '@platform/http';
import { createClientResolver, mcpResource } from '@platform/oauth';
import { createUserTokenVerifier } from '@platform/security';
import { createApiApp } from './app.js';
import { readApiEnvironment } from './env.js';

const env = readApiEnvironment(process.env);
const logger = createLogger('api', env.LOG_LEVEL);

const database = env.API_DATABASE_URL
  ? createPostgresDatabase({
      connectionString: env.API_DATABASE_URL,
      tls: env.APP_ENV !== 'development',
      caCertificate: env.DATABASE_CA_CERT,
      onIdleError: (error) => {
        logger.error({ err: error }, 'idle database connection failed');
      },
    })
  : null;
const verifyUserToken = env.SUPABASE_URL ? createUserTokenVerifier(env.SUPABASE_URL) : null;

if (!database || !verifyUserToken) {
  logger.warn('Supabase is not fully configured, so /v1 will refuse every request');
}

startServer({
  app: createApiApp({
    logger,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    database,
    verifyUserToken,
    webOrigin: env.WEB_PUBLIC_URL,
    authorizationServer: {
      issuer: env.MCP_PUBLIC_URL,
      resource: mcpResource(env.MCP_PUBLIC_URL),
      scopes: [...AGENT_SCOPES],
      resolveClient: createClientResolver(undefined, (error) => {
        logger.warn({ err: error }, 'could not load client metadata');
      }),
    },
  }),
  host: env.HOST,
  port: env.PORT,
  logger,
  onShutdown: async () => {
    await database?.close();
  },
});
