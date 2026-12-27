import { withUser, type Database, type Queryable } from '@platform/database';
import { HttpError } from '@platform/http';
import type { AuthenticatedUser, UserTokenVerifier } from '@platform/security';
import type { Request, RequestHandler, Response } from 'express';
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

export interface UserRoute {
  (handler: (context: UserRouteContext) => Promise<UserRouteResult>): RequestHandler;
  /**
   * Runs prepare after authentication and before the transaction opens. Slow work such as outgoing
   * requests belongs there, so that it does not hold a database connection.
   */
  prepared: <Prepared>(
    prepare: (req: Request) => Promise<Prepared>,
    handler: (context: UserRouteContext & { prepared: Prepared }) => Promise<UserRouteResult>,
  ) => RequestHandler;
  /**
   * Runs finish after the transaction was committed, for slow work that needs what was read there. It
   * sends the answer itself.
   */
  finished: <Value>(
    handler: (context: UserRouteContext) => Promise<Value>,
    finish: (value: Value, req: Request, res: Response) => Promise<void>,
  ) => RequestHandler;
}

/**
 * The only way /v1 handlers are built. Authentication always runs first, and handlers receive a
 * user-scoped transaction instead of the database, so a route cannot skip either check.
 */
export function createUserRoute({ database, verifyUserToken }: UserRouteDependencies): UserRoute {
  const authenticate = async (req: Request) => {
    const user = await authenticateRequest(req, verifyUserToken);
    if (!database) {
      throw new HttpError(503, 'database_not_configured', 'The database is not configured.');
    }
    return { user, database };
  };
  const finished: UserRoute['finished'] = (handler, finish) => async (req, res) => {
    const { user, database } = await authenticate(req);
    const value = await withUser(database, user, (tx) => handler({ req, user, tx }));
    await finish(value, req, res);
  };
  const prepared: UserRoute['prepared'] = (prepare, handler) => async (req, res) => {
    const { user, database } = await authenticate(req);
    const ready = await prepare(req);
    const { status = 200, body } = await withUser(database, user, (tx) =>
      handler({ req, user, tx, prepared: ready }),
    );
    res.status(status).set('Cache-Control', 'no-store');
    if (body === undefined) res.end();
    else res.json(body);
  };
  return Object.assign(
    (handler: (context: UserRouteContext) => Promise<UserRouteResult>) =>
      prepared(() => Promise.resolve(), handler),
    { prepared, finished },
  );
}
