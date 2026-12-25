import {
  getOAuthProtectedResourceMetadataUrl,
  hostHeaderValidation,
  originValidation,
  requireBearerAuth,
} from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { AppEnvironment } from '@platform/config';
import {
  createServiceApp,
  errorHandler,
  healthRouter,
  limitRequests,
  notFound,
  type Logger,
} from '@platform/http';
import type { AgentAuthenticator } from '@platform/security';
import express, { type Express } from 'express';
import { mcpResource } from '@platform/oauth';
import { REQUIRED_SCOPE, createTokenVerifier } from './authentication.js';
import { oauthRoutes, type OAuthOptions } from './oauth/routes.js';
import { buildMcpServer } from './server.js';

export interface McpAppOptions {
  environment: AppEnvironment;
  logger: Logger;
  allowedHosts: string[];
  trustProxyHops: number;
  authenticators: readonly AgentAuthenticator[];
  /** OAuth sign-in for agents, or null when no database is configured to hold it. */
  oauth: OAuthOptions | null;
  /** Database health check, or null when no database is configured. */
  checkDatabase: (() => Promise<void>) | null;
  requestsPerMinute?: number;
}

export interface McpApp {
  app: Express;
  close: () => Promise<void>;
}

export function createMcpApp({
  environment,
  logger,
  allowedHosts,
  trustProxyHops,
  authenticators,
  oauth,
  checkDatabase,
  requestsPerMinute = 120,
}: McpAppOptions): McpApp {
  // Stateless: a fresh server per request, so instances can be added or replaced freely.
  const handler = createMcpHandler(({ authInfo }) => buildMcpServer(environment, authInfo), {
    onerror: (error) => {
      logger.warn({ err: error }, 'MCP request failed');
    },
  });
  const handleMcp = toNodeHandler(handler, {
    onerror: (error) => {
      logger.error({ err: error }, 'MCP adapter failed');
    },
  });

  const app = createServiceApp(logger, trustProxyHops);
  // Health checks come first because hosting platforms may probe by internal host name.
  app.use(healthRouter({ service: 'mcp', logger, dependencies: { database: checkDatabase } }));

  if (oauth) app.use(oauthRoutes(oauth, requestsPerMinute));

  app.all(
    '/mcp',
    hostHeaderValidation(allowedHosts),
    originValidation(allowedHosts),
    limitRequests(requestsPerMinute),
    requireBearerAuth({
      verifier: createTokenVerifier(authenticators, oauth?.service ?? null),
      requiredScopes: [REQUIRED_SCOPE],
      // Tells a client that is not signed in where to start.
      ...(oauth && {
        resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(
          new URL(mcpResource(oauth.mcpOrigin)),
        ),
      }),
    }),
    // Bodies are parsed only after the caller has been authenticated.
    express.json({ limit: '64kb' }),
    async (req, res) => {
      await handleMcp(req, res, req.body);
    },
  );

  app.use(notFound, errorHandler());
  return { app, close: () => handler.close() };
}
