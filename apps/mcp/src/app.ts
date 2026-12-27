import {
  getOAuthProtectedResourceMetadataUrl,
  hostHeaderValidation,
  originValidation,
  requireBearerAuth,
} from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { REQUIRED_SCOPE } from '@platform/contracts';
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
import { createTokenVerifier, toolCaller } from './authentication.js';
import { recordConnectionSteps, type StepRecorder } from './connection-steps.js';
import { oauthRoutes, type OAuthOptions } from './oauth/routes.js';
import { buildMcpServer } from './server.js';
import { requireToolPermission } from './tool-permission.js';
import type { ToolRunner } from './tools/runner.js';

export interface McpAppOptions {
  logger: Logger;
  allowedHosts: string[];
  trustProxyHops: number;
  authenticators: readonly AgentAuthenticator[];
  toolRunner: ToolRunner;
  /** Notes which protocol steps a signed-in client reached, or null without a database. */
  recordStep: StepRecorder | null;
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
  logger,
  allowedHosts,
  trustProxyHops,
  authenticators,
  toolRunner,
  recordStep,
  oauth,
  checkDatabase,
  requestsPerMinute = 120,
}: McpAppOptions): McpApp {
  // Stateless: a fresh server per request, so instances can be added or replaced freely.
  const handler = createMcpHandler(
    ({ authInfo, requestInfo }) =>
      buildMcpServer(authInfo, toolCaller(authInfo), toolRunner, requestInfo?.signal),
    {
      onerror: (error) => {
        logger.warn({ err: error }, 'MCP request failed');
      },
      // No tool sends progress, so one JSON answer is enough.
      responseMode: 'json',
      // The tool list never changes during a connection, so there is nothing to subscribe to.
      maxSubscriptions: 0,
    },
  );
  const handleMcp = toNodeHandler(handler, {
    onerror: (error) => {
      logger.error({ err: error }, 'MCP adapter failed');
    },
  });

  // Tells a client that is not signed in where to start.
  const resourceMetadataUrl = oauth
    ? getOAuthProtectedResourceMetadataUrl(new URL(mcpResource(oauth.mcpOrigin)))
    : undefined;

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
      ...(resourceMetadataUrl && { resourceMetadataUrl }),
    }),
    // Bodies are parsed only after the caller has been authenticated.
    express.json({ limit: '64kb' }),
    ...(recordStep ? [recordConnectionSteps(recordStep)] : []),
    requireToolPermission(toolRunner, resourceMetadataUrl),
    async (req, res) => {
      await handleMcp(req, res, req.body);
    },
  );

  app.use(notFound, errorHandler());
  return { app, close: () => handler.close() };
}
