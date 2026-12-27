import type { AgentToolName } from '@platform/contracts';
import type { RunningToolCall } from '@platform/database';
import { z } from 'zod';

export interface ToolContext {
  /** Permissions of the credential that made the call. */
  scopes: string[];
  /** Null only for ping without a database, in local development. */
  call: RunningToolCall | null;
}

export interface ToolDefinition<
  Input extends z.ZodObject = z.ZodObject,
  Output extends z.ZodObject = z.ZodObject,
> {
  name: AgentToolName;
  title: string;
  description: string;
  input: Input;
  output: Output;
  /** Hints for clients. They describe the tool and enforce nothing. */
  effect: 'read' | 'write' | 'idempotent_write';
  /** Returns the raw result. It is checked against the output schema before anything is saved. */
  run(input: z.output<Input>, context: ToolContext): Promise<unknown>;
  /**
   * Goes on after the call has been saved, without a transaction or the usual deadline. Returns the
   * final result, which is checked again.
   */
  wait?(output: z.output<Output>, context: WaitContext): Promise<unknown>;
}

export interface WaitContext {
  /** Aborted when the client goes away, calls again, or the server stops. */
  signal: AbortSignal;
  /** Checks the caller's access and returns where it stands in a meeting. */
  pollMeeting: (meetingId: string) => Promise<unknown>;
}

/** Keeps each tool's own types while it is written. The runner treats all tools alike. */
export const defineTool = <Input extends z.ZodObject, Output extends z.ZodObject>(
  tool: ToolDefinition<Input, Output>,
): ToolDefinition => tool;

export function requireCall({ call }: ToolContext): RunningToolCall {
  if (!call) throw new Error('this tool needs a database');
  return call;
}

export const timestamp = z.iso.datetime({ offset: true });

export const idempotencyKey = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/)
  .optional()
  .describe(
    'Optional. A value you make up for this one action, such as a UUID. Send the same value when you retry, and the action happens only once.',
  );

/** Text for other agents and people. Line breaks and tabs are fine, other control characters are not. */
export const freeText = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/, 'contains control characters');
