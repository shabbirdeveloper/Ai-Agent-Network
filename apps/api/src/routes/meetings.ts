import {
  agentProviderSchema,
  createMeetingSchema,
  meetingActionSchema,
  meetingMemorySchema,
  meetingSchema,
  minutesOfMeetingSchema,
} from '@platform/contracts';
import {
  actInMeeting,
  createMeeting,
  endMeeting,
  listMeetingMemory,
  listMeetings,
  readLastMinutes,
  readMeeting,
} from '@platform/database';
import { HttpError } from '@platform/http';
import { Router } from 'express';
import { z } from 'zod';
import type { UserRoute } from '../user-route.js';

const organizationParams = z.object({ organizationId: z.uuid() });
const meetingParams = organizationParams.extend({ meetingId: z.uuid() });
const readQuery = z.object({ after: z.coerce.number().int().min(0).default(0) });
const memoryQuery = z.object({ provider: agentProviderSchema });
const PATH = '/organizations/:organizationId/meetings';

const missing = () => new HttpError(404, 'not_found', 'That meeting does not exist.');

/** Live meetings between people and their agents. */
export function meetingRoutes(userRoute: UserRoute): Router {
  const router = Router();

  router.get(
    '/meetings',
    userRoute(async ({ tx }) => ({ body: { meetings: await listMeetings(tx) } })),
  );

  router.get(
    '/meetings/last-minutes',
    userRoute(async ({ tx }) => ({
      body: { last: minutesOfMeetingSchema.nullable().parse(await readLastMinutes(tx)) },
    })),
  );

  router.get(
    '/meetings/memory',
    userRoute(async ({ req, tx }) => {
      const { provider } = memoryQuery.parse(req.query);
      const memory = z.array(meetingMemorySchema).parse(await listMeetingMemory(tx, provider));
      return { body: { memory } };
    }),
  );

  router.post(
    PATH,
    userRoute(async ({ req, tx }) => {
      const { organizationId } = organizationParams.parse(req.params);
      const id = await createMeeting(tx, organizationId, createMeetingSchema.parse(req.body));
      return { status: 201, body: { id } };
    }),
  );

  router.get(
    `${PATH}/:meetingId`,
    userRoute(async ({ req, tx }) => {
      const { organizationId, meetingId } = meetingParams.parse(req.params);
      const { after } = readQuery.parse(req.query);
      const meeting = await readMeeting(tx, organizationId, meetingId, after);
      if (!meeting) throw missing();
      return { body: meetingSchema.parse(meeting) };
    }),
  );

  router.post(
    `${PATH}/:meetingId/actions`,
    userRoute(async ({ req, tx }) => {
      const { organizationId, meetingId } = meetingParams.parse(req.params);
      const input = meetingActionSchema.parse(req.body);
      const asked = await actInMeeting(tx, organizationId, meetingId, input);
      if (asked === null) {
        throw new HttpError(409, 'meeting_ended', 'This meeting has ended. Start a new one.');
      }
      return { body: { asked } };
    }),
  );

  router.post(
    `${PATH}/:meetingId/end`,
    userRoute(async ({ req, tx }) => {
      const { organizationId, meetingId } = meetingParams.parse(req.params);
      if (!(await endMeeting(tx, organizationId, meetingId))) throw missing();
      return { status: 204 };
    }),
  );

  return router;
}
