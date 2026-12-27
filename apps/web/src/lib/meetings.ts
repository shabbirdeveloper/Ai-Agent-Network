import 'server-only';
import {
  meetingActionResultSchema,
  meetingMemorySchema,
  meetingSchema,
  meetingSummarySchema,
  minutesOfMeetingSchema,
  type AgentProvider,
  type CreateMeetingInput,
  type Meeting,
  type MeetingAction,
  type MeetingMemory,
  type MeetingSummary,
  type MinutesOfMeeting,
  type SpeechRequest,
} from '@platform/contracts';
import { z } from 'zod';
import { callApi, callApiForBytes } from './api-client';

const meetingsResponse = z.object({ meetings: z.array(meetingSummarySchema) });
const memoryResponse = z.object({ memory: z.array(meetingMemorySchema) });
const lastMinutesResponse = z.object({ last: minutesOfMeetingSchema.nullable() });
const createdResponse = z.object({ id: z.uuid() });

export const meetingReference = z.object({ organizationId: z.uuid(), meetingId: z.uuid() });
export type MeetingReference = z.infer<typeof meetingReference>;

const pathOf = ({ organizationId, meetingId }: MeetingReference) =>
  `/organizations/${organizationId}/meetings/${meetingId}`;

export const loadMeetings = async (accessToken: string): Promise<MeetingSummary[]> =>
  (await callApi(accessToken, meetingsResponse, 'GET', '/meetings')).meetings;

/** Extra information on pages that also work without it, so a failure is a value here. */
export type Extra<T> = { ok: true; value: T } | { ok: false };

async function extra<T>(work: Promise<T>): Promise<Extra<T>> {
  try {
    return { ok: true, value: await work };
  } catch (error) {
    console.error('Could not load what was kept from meetings', error);
    return { ok: false };
  }
}

export const loadMeetingMemory = (
  accessToken: string,
  provider: AgentProvider,
): Promise<Extra<MeetingMemory[]>> =>
  extra(
    callApi(accessToken, memoryResponse, 'GET', `/meetings/memory?provider=${provider}`).then(
      ({ memory }) => memory,
    ),
  );

export const loadLastMinutes = (accessToken: string): Promise<Extra<MinutesOfMeeting | null>> =>
  extra(
    callApi(accessToken, lastMinutesResponse, 'GET', '/meetings/last-minutes').then(
      ({ last }) => last,
    ),
  );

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

export const loadSpokenPart = (
  accessToken: string,
  meeting: MeetingReference,
  request: SpeechRequest,
) => callApiForBytes(accessToken, 'POST', `${pathOf(meeting)}/speech`, request);

export const endMeeting = (accessToken: string, meeting: MeetingReference) =>
  callApi(accessToken, z.unknown(), 'POST', `${pathOf(meeting)}/end`);
