'use server';

import { createMeetingSchema, meetingActionSchema, type MeetingAction } from '@platform/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { describeFailure } from '@/lib/api-client';
import { attempt, type FormState } from '@/lib/attempt';
import {
  actInMeeting,
  createMeeting,
  endMeeting,
  meetingReference,
  type MeetingReference,
} from '@/lib/meetings';
import { requireSession } from '@/lib/session';

const MISSING = 'That meeting does not exist.';

export async function createMeetingAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const organization = z.uuid().safeParse(form.get('organizationId'));
  const input = createMeetingSchema.safeParse({
    topic: form.get('topic'),
    language: form.get('language'),
    agentIds: form.getAll('agentIds'),
  });
  if (!organization.success || !input.success) {
    return { error: 'Enter a topic of up to 200 characters and choose one to six agents.' };
  }
  const result = await attempt((token) => createMeeting(token, organization.data, input.data));
  if (result.error !== null) return { error: result.error };
  redirect(`/meetings/${organization.data}/${result.value}`);
}

export interface MeetingActionState extends FormState {
  /** How many agents got a turn. */
  asked: number;
}

/** Does not reload the page's data, because the page fetches the meeting by itself. */
export async function actInMeetingAction(
  meeting: MeetingReference,
  action: MeetingAction,
): Promise<MeetingActionState> {
  const reference = meetingReference.safeParse(meeting);
  if (!reference.success) return { error: MISSING, asked: 0 };
  const input = meetingActionSchema.safeParse(action);
  if (!input.success) return { error: 'Say something of up to 2,000 characters.', asked: 0 };
  const session = await requireSession();
  if (session.state !== 'signed_in') return { error: 'Sign in first.', asked: 0 };
  try {
    const { asked } = await actInMeeting(session.accessToken, reference.data, input.data);
    return { error: null, asked };
  } catch (error) {
    return { error: describeFailure(error), asked: 0 };
  }
}

export async function endMeetingAction(meeting: MeetingReference): Promise<FormState> {
  const reference = meetingReference.safeParse(meeting);
  if (!reference.success) return { error: MISSING };
  const { error } = await attempt((token) => endMeeting(token, reference.data));
  return { error };
}
