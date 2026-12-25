import { createTaskSchema, postMessageSchema, renameAgentSchema } from '@platform/contracts';
import {
  createTask,
  disconnectAgent,
  listConnectionSteps,
  loadExchange,
  postMessage,
  renameAgent,
} from '@platform/database';
import { HttpError } from '@platform/http';
import { Router } from 'express';
import { z } from 'zod';
import type { UserRoute } from '../user-route.js';

const agentParams = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const PATH = '/organizations/:organizationId/agents/:agentId';

const missing = () => new HttpError(404, 'not_found', 'That agent does not exist or is disabled.');

/** Work with one agent of any provider: its name, its access, its messages and its tasks. */
export function agentRoutes(userRoute: UserRoute): Router {
  const router = Router();

  router.patch(
    PATH,
    userRoute(async ({ req, tx }) => {
      const { organizationId, agentId } = agentParams.parse(req.params);
      const { displayName } = renameAgentSchema.parse(req.body);
      const agent = await renameAgent(tx, organizationId, agentId, displayName);
      if (!agent) throw missing();
      return { body: { agent } };
    }),
  );

  router.post(
    `${PATH}/disconnect`,
    userRoute(async ({ req, tx }) => {
      const { organizationId, agentId } = agentParams.parse(req.params);
      if (!(await disconnectAgent(tx, organizationId, agentId))) throw missing();
      return { status: 204 };
    }),
  );

  router.get(
    `${PATH}/connection-steps`,
    userRoute(async ({ req, tx }) => ({
      body: { steps: await listConnectionSteps(tx, agentParams.parse(req.params)) },
    })),
  );

  router.get(
    `${PATH}/exchange`,
    userRoute(async ({ req, tx }) => {
      const exchange = await loadExchange(tx, agentParams.parse(req.params));
      if (!exchange) throw missing();
      return { body: exchange };
    }),
  );

  router.post(
    `${PATH}/messages`,
    userRoute(async ({ req, tx, user }) => {
      const input = postMessageSchema.parse(req.body);
      if (!(await postMessage(tx, agentParams.parse(req.params), user.id, input))) throw missing();
      return { status: 201 };
    }),
  );

  router.post(
    `${PATH}/tasks`,
    userRoute(async ({ req, tx, user }) => {
      const input = createTaskSchema.parse(req.body);
      if (!(await createTask(tx, agentParams.parse(req.params), user.id, input))) throw missing();
      return { status: 201 };
    }),
  );

  return router;
}
