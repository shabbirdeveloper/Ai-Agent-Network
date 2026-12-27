import 'server-only';
import {
  meetingActionResultSchema,
  meetingSchema,
  meetingSummarySchema,
  type CreateMeetingInput,
  type Meeting,
  type MeetingAction,
  type MeetingSummary,
} from '@platform/contracts';
import { z } from 'zod';
import { callApi } from './api-client';

const meetingsResponse = z.object({ meetings: z.array(meetingSummarySchema) });
const createdResponse = z.object({ id: z.uuid() });

export const meetingReference = z.object({ organizationId: z.uuid(), meetingId: z.uuid() });
export type MeetingReference = z.infer<typeof meetingReference>;

const pathOf = ({ organizationId, meetingId }: MeetingReference) =>
  `/organizations/${organizationId}/meetings/${meetingId}`;

export const loadMeetings = async (accessToken: string): Promise<MeetingSummary[]> =>
  (await callApi(accessToken, meetingsResponse, 'GET', '/meetings')).meetings;

export const createMeeting = async (
  accessToken: string,
  organizationId: string,
  input: CreateMeetingInput,
): Promise<string> =>
  (
    await callApi(
      accessToken,
      createdResponse,
      'POST',
      `/organizations/${organizationId}/meetings`,
      input,
    )
  ).id;

export const loadMeeting = (
  accessToken: string,
  meeting: MeetingReference,
  after: number,
): Promise<Meeting> =>
  callApi(accessToken, meetingSchema, 'GET', `${pathOf(meeting)}?after=${after}`);

export const actInMeeting = (
  accessToken: string,
  meeting: MeetingReference,
  action: MeetingAction,
) => callApi(accessToken, meetingActionResultSchema, 'POST', `${pathOf(meeting)}/actions`, action);

export const endMeeting = (accessToken: string, meeting: MeetingReference) =>
  callApi(accessToken, z.unknown(), 'POST', `${pathOf(meeting)}/end`);
