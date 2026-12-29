import { workQuerySchema } from '@platform/contracts';
import { listWork } from '@platform/database';
import { Router } from 'express';
import type { UserRoute } from '../user-route.js';

/** What agents finished, for all of them, one provider or one agent. */
export function workRoutes(userRoute: UserRoute): Router {
  const router = Router();
  router.get(
    '/work',
    userRoute(async ({ req, tx }) => ({
      body: await listWork(tx, workQuerySchema.parse(req.query)),
    })),
  );
  return router;
}
