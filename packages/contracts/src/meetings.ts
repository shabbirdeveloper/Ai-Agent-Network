import { z } from 'zod';
import { agentProviderSchema } from './providers.js';

const timestamp = z.iso.datetime({ offset: true });

/** What is spoken. The value is the language tag that browsers use for speech. */
export const MEETING_LANGUAGES = ['ur-PK', 'hi-IN', 'en-US'] as const;
export const meetingLanguageSchema = z.enum(MEETING_LANGUAGES);
export type MeetingLanguage = z.infer<typeof meetingLanguageSchema>;

/** Room for the agent to think out a real answer, but still short enough to listen to. */
export const MAX_SPOKEN_LENGTH = 2_000;
export const MAX_MEETING_AGENTS = 6;

const text = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/, 'contains control characters');

export const createMeetingSchema = z.strictObject({
  topic: text(200),
  language: meetingLanguageSchema,
  agentIds: z
    .array(z.uuid())
    .min(1)
    .max(MAX_MEETING_AGENTS)
    .refine((ids) => new Set(ids).size === ids.length, 'Agents must be unique'),
});
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;

export const MAX_ROUNDS = 5;
/** First each agent gives its own view, then they answer each other. Used when nothing is chosen. */
export const DISCUSSION_ROUNDS = 3;

/** What a person does in a meeting. Only this gives agents a turn. */
export const meetingActionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('say'),
    text: text(MAX_SPOKEN_LENGTH),
    /** Only this agent answers and the others just hear it. Null is for everyone who is there. */
    agentId: z.uuid().nullable(),
    /**
     * How often each agent speaks when everyone is asked. More than once is a discussion, and that
     * is also what happens when this is left out.
     */
    rounds: z.int().min(1).max(MAX_ROUNDS).optional(),
  }),
  /** The agents answer each other for a fixed number of rounds. */
  z.strictObject({ action: z.literal('discuss'), rounds: z.int().min(1).max(MAX_ROUNDS) }),
  /** Nobody else gets a turn. An agent that is already thinking may still finish. */
  z.strictObject({ action: z.literal('stop') }),
  z.strictObject({ action: z.literal('summarize'), agentId: z.uuid() }),
]);
export type MeetingAction = z.infer<typeof meetingActionSchema>;

/** How many agents were asked. Zero means that none of them is in the meeting now. */
export const meetingActionResultSchema = z.object({ asked: z.int() });

export const meetingTurnKindSchema = z.enum(['answer', 'discuss', 'summary']);
export type MeetingTurnKind = z.infer<typeof meetingTurnKindSchema>;

/**
 * Worked out from calls that really arrived. "listening" means that a call of the agent is waiting
 * at this moment, "returning" that one ended seconds ago.
 */
export const participantStateSchema = z.enum([
  'not_joined',
  'listening',
  'thinking',
  'returning',
  'gone',
]);
export type ParticipantState = z.infer<typeof participantStateSchema>;

export const meetingParticipantSchema = z.object({
  agentId: z.uuid(),
  name: z.string(),
  provider: agentProviderSchema,
  state: participantStateSchema,
  waitingTurn: z.enum(['queued', 'open']).nullable(),
  /** From joining to the last sign of the agent. Null when it never joined. */
  stayedSeconds: z.int().nullable(),
  answers: z.int(),
  missed: z.int(),
  averageAnswerMs: z.int().nullable(),
});
export type MeetingParticipant = z.infer<typeof meetingParticipantSchema>;

export const meetingEntrySchema = z.object({
  id: z.uuid(),
  sequence: z.int(),
  fromAgent: z.boolean(),
  agentId: z.uuid().nullable(),
  speaker: z.string().nullable(),
  /** Untrusted text when it comes from an agent. */
  body: z.string(),
  createdAt: timestamp,
  kind: meetingTurnKindSchema.nullable(),
  /** Written after the meeting had ended. An API from before the minutes does not send it. */
  isMinutes: z.boolean().default(false),
  /** From the start of the turn until the answer arrived. Null for people. */
  answerMs: z.int().nullable(),
});
export type MeetingEntry = z.infer<typeof meetingEntrySchema>;

export const meetingSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  topic: z.string(),
  language: meetingLanguageSchema,
  live: z.boolean(),
  createdAt: timestamp,
  canSpeak: z.boolean(),
  /** The most rounds a person can choose. Zero from an API that is older than that choice. */
  maxRounds: z.int().default(0),
  /** Whether this server can read answers aloud with voices better than the browser's. */
  naturalVoices: z.boolean().default(false),
  /** The agent that is asked for the minutes now, after the end of the meeting. */
  minutesBy: z.string().nullable().default(null),
  participants: z.array(meetingParticipantSchema),
  /** Only entries after the requested sequence. */
  entries: z.array(meetingEntrySchema),
});
export type Meeting = z.infer<typeof meetingSchema>;

export const meetingSummarySchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  topic: z.string(),
  live: z.boolean(),
  createdAt: timestamp,
  agentNames: z.array(z.string()),
});
export type MeetingSummary = z.infer<typeof meetingSummarySchema>;

/** Always the words of an agent. We never write minutes ourselves. */
export const meetingMinutesSchema = z.object({
  /** Untrusted text from an agent. */
  body: z.string(),
  /** Null when the agent no longer exists. */
  author: z.string().nullable(),
  provider: agentProviderSchema.nullable(),
  /** False when this is only a summary that was asked for during the meeting. */
  atEnd: z.boolean(),
  createdAt: timestamp,
});
export type MeetingMinutes = z.infer<typeof meetingMinutesSchema>;

export const minutesOfMeetingSchema = z.object({
  meetingId: z.uuid(),
  organizationId: z.uuid(),
  topic: z.string(),
  language: meetingLanguageSchema,
  createdAt: timestamp,
  /** Null when no agent wrote any. */
  minutes: meetingMinutesSchema.nullable(),
  minutesBy: z.string().nullable(),
});
export type MinutesOfMeeting = z.infer<typeof minutesOfMeetingSchema>;

/** What one agent keeps from one meeting that it joined. */
export const meetingMemorySchema = minutesOfMeetingSchema.extend({
  agentId: z.uuid(),
  agentName: z.string(),
  statementCount: z.int(),
  /** Its own words, oldest first. At most the last 30. Untrusted text. */
  statements: z.array(z.object({ id: z.uuid(), body: z.string(), createdAt: timestamp })),
});
export type MeetingMemory = z.infer<typeof meetingMemorySchema>;
