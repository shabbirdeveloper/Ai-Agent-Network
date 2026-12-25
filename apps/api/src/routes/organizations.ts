import { createAgentSchema, createOrganizationSchema } from '@platform/contracts';
import {
  createAgent,
  createOrganization,
  listAgents,
  listConnections,
  listOrganizations,
} from '@platform/database';
import { Router } from 'express';
import { z } from 'zod';
import type { UserRoute } from '../user-route.js';

const organizationParams = z.object({ organizationId: z.uuid() });

export function organizationRoutes(userRoute: UserRoute): Router {
  const router = Router();

  router.get(
    '/organizations',
    userRoute(async ({ tx, user }) => ({
      body: { organizations: await listOrganizations(tx, user.id) },
    })),
  );

  router.post(
    '/organizations',
    userRoute(async ({ req, tx }) => {
      const input = createOrganizationSchema.parse(req.body);
      return { status: 201, body: { organization: await createOrganization(tx, input) } };
    }),
  );

  router.get(
    '/organizations/:organizationId/agents',
    userRoute(async ({ req, tx }) => {
      const { organizationId } = organizationParams.parse(req.params);
      return { body: { agents: await listAgents(tx, organizationId) } };
    }),
  );

  router.post(
    '/organizations/:organizationId/agents',
    userRoute(async ({ req, tx, user }) => {
      const { organizationId } = organizationParams.parse(req.params);
      const input = createAgentSchema.parse(req.body);
      const agent = await createAgent(tx, organizationId, user.id, input);
      return { status: 201, body: { agent } };
    }),
  );

  router.get(
    '/connections',
    userRoute(async ({ tx }) => ({ body: { connections: await listConnections(tx) } })),
  );

  return router;
}
