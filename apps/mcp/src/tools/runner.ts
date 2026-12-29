import type { CallToolResult } from '@modelcontextprotocol/server';
import {
  ToolRefusal,
  classifyDatabaseError,
  pollMeeting,
  withToolCall,
  type CallerProof,
  type Database,
  type RefusalCode,
} from '@platform/database';
import type { Logger } from '@platform/http';
import type { ToolContext, ToolDefinition } from './definition.js';
import { InvalidCursorError } from './pages.js';

type ToolErrorCode =
  RefusalCode | 'invalid_cursor' | 'timed_out' | 'temporarily_unavailable' | 'internal_error';

/** Written for the agent, so that it can correct itself or tell its user what to do. */
const MESSAGES: Readonly<Record<ToolErrorCode, string>> = {
  unauthorized: 'This connection has ended. Ask your user to connect again.',
  forbidden: 'You do not have permission to use this tool. An owner can grant it in the dashboard.',
  rate_limited: 'Too many calls. Wait a minute before the next one.',
  key_reused: 'That idempotencyKey was used for a different request. Use a new one.',
  agent_not_found: 'There is no active agent with that id in your organization. See list_agents.',
  task_not_found: 'There is no task with that id that you created or were given. See get_tasks.',
  task_closed: 'That task is already completed or cancelled.',
  not_assignee: 'Only the agent that the task is assigned to can do that.',
  recipient_is_self: 'You cannot send a message to yourself.',
  not_creator: 'Only the agent that created the task can cancel it.',
  too_many_requests_pending:
    'You already have 20 approval requests waiting. Wait for answers before you ask again.',
  exchange_limit:
    'You and that agent have exchanged 20 messages and tasks in the last hour. Stop here and tell your user.',
  people_message_limit:
    'You have sent 30 messages to people in the last hour. Wait before you send more.',
  turn_not_found: 'That is not one of your turns. Call wait_for_turn to get the current one.',
  meeting_ended: 'The meeting has ended. Stop here and tell your user.',
  work_limit: 'You have shared 30 pieces of work in the last hour. Wait before you share more.',
  invalid_cursor: 'That cursor is not valid. Start again without one.',
  timed_out: 'The call took too long and was stopped. Try again with the same idempotencyKey.',
  temporarily_unavailable: 'The service is not available right now. Try again shortly.',
  internal_error: 'Something went wrong on our side. Nothing was changed.',
};
const RETRYABLE = new Set<ToolErrorCode>(['rate_limited', 'timed_out', 'temporarily_unavailable']);

class ToolTimeout extends Error {}

function errorCode(error: unknown): ToolErrorCode {
  if (error instanceof ToolRefusal) return error.code;
  if (error instanceof InvalidCursorError) return 'invalid_cursor';
  if (error instanceof ToolTimeout) return 'timed_out';
  if (classifyDatabaseError(error) === 'unavailable') return 'temporarily_unavailable';
  return 'internal_error';
}

const errorResult = (code: ToolErrorCode): CallToolResult => ({
  isError: true,
  content: [
    {
      type: 'text',
      text: JSON.stringify({
        error: { code, message: MESSAGES[code], retryable: RETRYABLE.has(code) },
      }),
    },
  ],
});

export interface ToolCaller {
  agentId: string;
  scopes: string[];
  proof: CallerProof;
  /** Signed in with the local test credential, which no database knows. It can only ping. */
  local: boolean;
}

export interface ToolRunnerOptions {
  /** Null in local development without a database. Only ping works then. */
  database: Database | null;
  resource: string;
  logger: Logger;
  callsPerMinute?: number;
  timeoutMs?: number;
}

export interface ToolRunner {
  readonly hasDatabase: boolean;
  run(
    tool: ToolDefinition,
    input: Record<string, unknown>,
    caller: ToolCaller,
    /** Aborted when the client goes away. Only tools that wait look at it. */
    signal?: AbortSignal,
  ): Promise<CallToolResult>;
  /** Ends every waiting call at once, so that the server can stop. */
  stopWaiting(): void;
}

/** Runs tools for the protocol layer: permission check, deadline, output check, record and log. */
export function createToolRunner({
  database,
  resource,
  logger,
  callsPerMinute = 60,
  timeoutMs = 10_000,
}: ToolRunnerOptions): ToolRunner {
  async function execute(
    tool: ToolDefinition,
    input: Record<string, unknown>,
    { scopes, proof, local }: ToolCaller,
    deadline: AbortSignal,
  ) {
    const work = async (call: ToolContext['call']) => {
      const output = tool.output.parse(await tool.run(input, { scopes, call }));
      // The caller has been told that this failed, so it must not be saved.
      if (deadline.aborted) throw new ToolTimeout();
      return output;
    };
    if (!database || local) return work(null);
    const { idempotencyKey } = input;
    return withToolCall(
      database,
      {
        proof,
        resource,
        tool: tool.name,
        input,
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
        maxPerMinute: callsPerMinute,
        describeFailure: errorCode,
      },
      work,
    );
  }

  const stopping = new AbortController();
  /** The waiting call of each agent. A newer one replaces it, so an agent holds one connection. */
  const waiting = new Map<string, AbortController>();

  async function keepWaiting(
    tool: ToolDefinition,
    output: Record<string, unknown>,
    { agentId, proof }: ToolCaller,
    signal: AbortSignal | undefined,
  ) {
    if (!database || !tool.wait) return output;
    const replaced = new AbortController();
    waiting.get(agentId)?.abort();
    waiting.set(agentId, replaced);
    try {
      return tool.output.parse(
        await tool.wait(output, {
          signal: AbortSignal.any([stopping.signal, replaced.signal, ...(signal ? [signal] : [])]),
          pollMeeting: (meetingId) => pollMeeting(database, proof, resource, meetingId),
        }),
      );
    } finally {
      if (waiting.get(agentId) === replaced) waiting.delete(agentId);
    }
  }

  return {
    hasDatabase: database !== null,
    stopWaiting: () => {
      stopping.abort();
    },
    async run(tool, input, caller, signal) {
      const startedAt = performance.now();
      const deadline = new AbortController();
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          deadline.abort();
          reject(new ToolTimeout());
        }, timeoutMs);
      });
      const log = (code: ToolErrorCode | null, error?: unknown) => {
        const entry = {
          tool: tool.name,
          agentId: caller.agentId,
          outcome: code ?? 'ok',
          durationMs: Math.round(performance.now() - startedAt),
        };
        if (code === 'internal_error') logger.error({ ...entry, err: error }, 'tool call');
        else logger.info(entry, 'tool call');
      };
      try {
        const execution = execute(tool, input, caller, deadline.signal);
        // After a timeout nobody waits for this any more.
        execution.catch(() => undefined);
        const saved = await Promise.race([execution, timeout]);
        clearTimeout(timer);
        const output = await keepWaiting(tool, saved, caller, signal);
        log(null);
        return {
          structuredContent: output,
          content: [{ type: 'text', text: JSON.stringify(output) }],
        };
      } catch (error) {
        const code = errorCode(error);
        log(code, error);
        return errorResult(code);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
