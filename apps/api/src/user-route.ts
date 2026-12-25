import { withUser, type Database, type Queryable } from '@platform/database';
import { HttpError } from '@platform/http';
import type { AuthenticatedUser, UserTokenVerifier } from '@platform/security';
import type { Request, RequestHandler } from 'express';
import { authenticateRequest } from './authentication.js';

export interface UserRouteDependencies {
  database: Database | null;
  verifyUserToken: UserTokenVerifier | null;
}

export interface UserRouteContext {
  req: Request;
  user: AuthenticatedUser;
  /** A transaction running as this user, with row level security applied. */
  tx: Queryable;
}

export interface UserRouteResult {
  status?: number;
  body?: unknown;
}

export type UserRoute = (
  handler: (context: UserRouteContext) => Promise<UserRouteResult>,
) => RequestHandler;

/**
 * The only way /v1 handlers are built. Authentication always runs first, and handlers receive a
 * user-scoped transaction instead of the database, so a route cannot skip either check.
 */
export function createUserRoute({ database, verifyUserToken }: UserRouteDependencies): UserRoute {
  return (handler) => async (req, res) => {
    const user = await authenticateRequest(req, verifyUserToken);
    if (!database) {
      throw new HttpError(503, 'database_not_configured', 'The database is not configured.');
    }
    const { status = 200, body } = await withUser(database, user, (tx) =>
      handler({ req, user, tx }),
    );
    res.status(status).set('Cache-Control', 'no-store');
    if (body === undefined) res.end();
    else res.json(body);
  };
}
