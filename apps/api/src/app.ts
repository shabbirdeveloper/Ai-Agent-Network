import { classifyDatabaseError, type DatabaseErrorKind } from '@platform/database';
import {
  HttpError,
  createServiceApp,
  errorHandler,
  healthRouter,
  limitRequests,
  notFound,
  type Logger,
} from '@platform/http';
import type { AuthorizationServer } from '@platform/oauth';
import express, { type Express } from 'express';
import type { Synthesizer } from './natural-voice.js';
import { agentRoutes } from './routes/agents.js';
import { connectionRoutes } from './routes/connections.js';
import { credentialRoutes } from './routes/credentials.js';
import { linkRoutes } from './routes/links.js';
import { meetingRoutes } from './routes/meetings.js';
import { museRoutes } from './routes/muse.js';
import { organizationRoutes } from './routes/organizations.js';
import { workRoutes } from './routes/work.js';
import { createUserRoute, type UserRouteDependencies } from './user-route.js';

export interface NaturalVoiceService {
  synthesize: Synthesizer;
  /** Nothing more is sent once this many characters were sent in a month. */
  monthlyCharacters: number;
}

export interface ApiDependencies extends UserRouteDependencies {
  logger: Logger;
  trustProxyHops: number;
  authorizationServer: AuthorizationServer;
  requestsPerMinute?: number;
  /** Reads answers aloud in meetings. Without it the browser's own voices are used. */
  naturalVoice?: NaturalVoiceService | null;
}

const DATABASE_ERRORS: Readonly<Record<DatabaseErrorKind, [number, string, string]>> = {
  forbidden: [403, 'forbidden', 'You do not have permission to do that.'],
  conflict: [409, 'conflict', 'Something with that name already exists.'],
  not_found: [404, 'not_found', 'That item does not exist.'],
  invalid: [400, 'invalid_request', 'The request is not valid.'],
  unavailable: [503, 'database_unavailable', 'The database is not responding. Try again shortly.'],
};

function mapDatabaseError(error: unknown): HttpError | null {
  const kind = classifyDatabaseError(error);
  return kind && new HttpError(...DATABASE_ERRORS[kind]);
}

export function createApiApp({
  logger,
  trustProxyHops,
  authorizationServer,
  requestsPerMinute = 240,
  naturalVoice = null,
  database,
  verifyUserToken,
}: ApiDependencies): Express {
  const app = createServiceApp(logger, trustProxyHops);
  const userRoute = createUserRoute({ database, verifyUserToken });

  app.use(
    healthRouter({
      service: 'api',
      logger,
      dependencies: {
        database: database && (() => database.ping()),
        authentication: verifyUserToken && (() => Promise.resolve()),
      },
    }),
  );

  // No CORS headers: browsers never call this API directly, the web app's server does.
  app.use(
    '/v1',
    limitRequests(requestsPerMinute),
    express.json({ limit: '32kb' }),
    organizationRoutes(userRoute),
    credentialRoutes(userRoute),
    connectionRoutes(userRoute, authorizationServer),
    linkRoutes(userRoute),
    agentRoutes(userRoute),
    workRoutes(userRoute),
    meetingRoutes(userRoute, naturalVoice),
    museRoutes(userRoute, { mcpOrigin: authorizationServer.issuer }),
  );
  app.use(notFound, errorHandler(mapDatabaseError));
  return app;
}
