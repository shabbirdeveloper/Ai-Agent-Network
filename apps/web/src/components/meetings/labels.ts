import type {
  Meeting,
  MeetingLanguage,
  MeetingMinutes,
  MeetingParticipant,
  ParticipantState,
} from '@platform/contracts';

export const LANGUAGE_NAMES: Readonly<Record<MeetingLanguage, string>> = {
  'ur-PK': 'Urdu',
  'hi-IN': 'Hindi (Urdu bol chaal, written in Hindi letters)',
  'en-US': 'English',
};

export const STATE_LABELS: Readonly<
  Record<ParticipantState, { label: string; variant: 'neutral' | 'open' | 'live' }>
> = {
  not_joined: { label: 'Not joined', variant: 'neutral' },
  listening: { label: 'Listening', variant: 'live' },
  thinking: { label: 'Thinking', variant: 'open' },
  returning: { label: 'Just a moment', variant: 'open' },
  gone: { label: 'Left', variant: 'neutral' },
};

/** Not in the meeting now, so it cannot be asked. */
export const isAbsent = ({ state }: MeetingParticipant) =>
  state === 'not_joined' || state === 'gone';

export const seconds = (milliseconds: number) => `${(milliseconds / 1_000).toFixed(1)} s`;

/** The same choice as on the other pages: the minutes, or else the last summary. */
export function minutesOf({ entries, participants }: Meeting): MeetingMinutes | null {
  const entry =
    entries.findLast(({ isMinutes }) => isMinutes) ??
    entries.findLast(({ kind }) => kind === 'summary');
  if (!entry) return null;
  return {
    body: entry.body,
    author: entry.speaker,
    provider: participants.find(({ agentId }) => agentId === entry.agentId)?.provider ?? null,
    atEnd: entry.isMinutes,
    createdAt: entry.createdAt,
  };
}

/** What was measured about an agent in this meeting. */
export function describeStay({
  stayedSeconds,
  answers,
  missed,
  averageAnswerMs,
}: MeetingParticipant): string | null {
  if (stayedSeconds === null) return null;
  const minutes = Math.floor(stayedSeconds / 60);
  return [
    minutes > 0 ? `Stayed ${minutes} min` : `Stayed ${Math.max(stayedSeconds, 0)} s`,
    `${answers} ${answers === 1 ? 'answer' : 'answers'}`,
    ...(averageAnswerMs === null ? [] : [`${seconds(averageAnswerMs)} on average`]),
    ...(missed > 0 ? [`${missed} missed`] : []),
  ].join(' · ');
}

/** What the person sends to an agent in its own app. The same text works for every provider. */
export const JOIN_MESSAGE = [
  'Join my meeting on my collaboration platform connector. Call wait_for_turn, and enable wait_for_turn and speak_in_meeting for yourself first if they are off.',
  'Then do what each answer says under "next": speak with speak_in_meeting when it is your turn, or call wait_for_turn again.',
  'Keep going without asking me or writing to me in between, until the status is ended.',
].join('\n');

/** How many answers a discussion takes. Those who have not come yet or have left get no turn. */
export function answersIn({ participants }: Meeting, rounds: number): number {
  const present = participants.filter((participant) => !isAbsent(participant)).length;
  return (present || participants.length) * rounds;
}
