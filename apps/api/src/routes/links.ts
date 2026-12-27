import { decideApprovalSchema } from '@platform/contracts';
import {
  decideApprovalRequest,
  listAgentLinks,
  listApprovalRequests,
  listSecurityEvents,
  listToolActivity,
} from '@platform/database';
import { HttpError } from '@platform/http';
import { Router } from 'express';
import { z } from 'zod';
import type { UserRoute } from '../user-route.js';

const agentParams = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const approvalParams = z.object({ organizationId: z.uuid(), requestId: z.uuid() });
const activityQuery = z.object({ before: z.uuid().optional() });

const AGENT_PATH = '/organizations/:organizationId/agents/:agentId';

/** What the dashboard shows about agents on the MCP server, and answers to their requests. */
export function linkRoutes(userRoute: UserRoute): Router {
  const router = Router();

  router.get(
    '/agent-links',
    userRoute(async ({ tx }) => ({ body: { links: await listAgentLinks(tx) } })),
  );

  router.get(
    `${AGENT_PATH}/activity`,
    userRoute(async ({ req, tx }) => ({
      body: await listToolActivity(
        tx,
        agentParams.parse(req.params),
        activityQuery.parse(req.query).before ?? null,
      ),
    })),
  );

  router.get(
    `${AGENT_PATH}/security-events`,
    userRoute(async ({ req, tx }) => ({
      body: { events: await listSecurityEvents(tx, agentParams.parse(req.params)) },
    })),
  );

  router.get(
    '/approval-requests',
    userRoute(async ({ tx }) => ({ body: { requests: await listApprovalRequests(tx) } })),
  );

  router.post(
    '/organizations/:organizationId/approval-requests/:requestId/decision',
    userRoute(async ({ req, tx }) => {
      const { organizationId, requestId } = approvalParams.parse(req.params);
      const { decision } = decideApprovalSchema.parse(req.body);
      const result = await decideApprovalRequest(
        tx,
        organizationId,
        requestId,
        decision === 'approve',
      );
      if (result === 'not_found') {
        throw new HttpError(404, 'not_found', 'That request does not exist.');
      }
      if (result === 'closed') {
        throw new HttpError(409, 'conflict', 'That request was already decided or has expired.');
      }
      return { status: 204 };
    }),
  );

  return router;
}
