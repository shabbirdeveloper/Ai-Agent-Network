import { authenticateAgent, createPostgresDatabase } from '@platform/database';
import { createLogger, startServer } from '@platform/http';
import type { AgentAuthenticator } from '@platform/security';
import { createMcpApp } from './app.js';
import { createDevAuthenticator } from './dev-credential.js';
import { readMcpEnvironment } from './env.js';

const env = readMcpEnvironment(process.env);
const logger = createLogger('mcp', env.LOG_LEVEL);

const database = env.AGENT_GATEWAY_DATABASE_URL
  ? createPostgresDatabase({
      connectionString: env.AGENT_GATEWAY_DATABASE_URL,
      tls: env.APP_ENV !== 'development',
      caCertificate: env.DATABASE_CA_CERT,
      onIdleError: (error) => {
        logger.error({ err: error }, 'idle database connection failed');
      },
    })
  : null;

const authenticators: AgentAuthenticator[] = [];
if (env.MCP_DEV_CREDENTIAL) authenticators.push(createDevAuthenticator(env.MCP_DEV_CREDENTIAL));
if (database) {
  authenticators.push({
    authenticate: ({ keyId, secretHash }) => authenticateAgent(database, keyId, secretHash),
  });
}
if (authenticators.length === 0) {
  logger.warn('no agent credentials are configured, so /mcp will refuse every request');
}

const { app, close } = createMcpApp({
  environment: env.APP_ENV,
  logger,
  allowedHosts: env.MCP_ALLOWED_HOSTS,
  trustProxyHops: env.TRUST_PROXY_HOPS,
  authenticators,
  checkDatabase: database && (() => database.ping()),
});

startServer({
  app,
  host: env.HOST,
  port: env.PORT,
  logger,
  onShutdown: async () => {
    await close();
    await database?.close();
  },
});
