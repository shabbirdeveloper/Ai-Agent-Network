import { createHash } from 'node:crypto';
import type { AgentToolName, ConnectionStepName } from '@platform/contracts';
import type { Database, Queryable } from './database.js';

/** Hashes that identify the caller. The database checks them again for every tool call. */
export interface CallerProof {
  /** Null for OAuth access tokens. */
  keyId: string | null;
  secretHash: string;
}

export interface ToolCallRequest {
  proof: CallerProof;
  /** The address that OAuth tokens must have been issued for. */
  resource: string;
  tool: AgentToolName;
  input: unknown;
  idempotencyKey: string | undefined;
  maxPerMinute: number;
  /** Names an unexpected failure for the history, such as "timed_out". */
  describeFailure: (error: unknown) => string;
}

/** A call that the database has accepted. It is only valid inside its own transaction. */
export interface RunningToolCall {
  id: string;
  /** Runs one of the private.tool_* functions as the calling agent. */
  run(functionName: ToolFunction, ...values: unknown[]): Promise<unknown>;
}

type ToolFunction = `tool_${Exclude<AgentToolName, 'ping'>}`;

export type RefusalCode =
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'key_reused'
  | 'agent_not_found'
  | 'task_not_found'
  | 'task_closed'
  | 'not_assignee'
  | 'recipient_is_self'
  | 'not_creator'
  | 'too_many_requests_pending'
  | 'exchange_limit'
  | 'people_message_limit'
  | 'turn_not_found'
  | 'meeting_ended'
  | 'work_limit';

/** A refusal with a known reason, as opposed to something going wrong. */
export class ToolRefusal extends Error {
  override readonly name = 'ToolRefusal';

  constructor(readonly code: RefusalCode) {
    super(code);
  }
}

const REFUSAL_BY_SQLSTATE: Readonly<Record<string, RefusalCode>> = {
  AG001: 'agent_not_found',
  AG002: 'task_not_found',
  AG003: 'task_closed',
  AG004: 'not_assignee',
  AG005: 'recipient_is_self',
  AG006: 'not_creator',
  AG007: 'too_many_requests_pending',
  AG008: 'exchange_limit',
  AG009: 'people_message_limit',
  AG010: 'turn_not_found',
  AG011: 'meeting_ended',
  AG012: 'work_limit',
};

function toRefusal(error: unknown): unknown {
  const code = error instanceof Error && 'code' in error ? error.code : null;
  const refusal = typeof code === 'string' ? REFUSAL_BY_SQLSTATE[code] : undefined;
  return refusal ? new ToolRefusal(refusal) : error;
}

const runningCall = (tx: Queryable, id: string): RunningToolCall => ({
  id,
  async run(functionName, ...values) {
    const parameters = [id, ...values].map((_value, index) => `$${index + 1}`).join(', ');
    // The function name is one of a fixed set of literals, never input.
    const { rows } = await tx.query<{ result: unknown }>(
      `select private.${functionName}(${parameters}) as result`,
      [id, ...values],
    );
    return rows[0]?.result;
  },
});

/**
 * Runs one tool call. The record of the call and its work share a transaction, but a failure undoes
 * only the work, so failed calls stay in the history. Requires the agent_gateway role.
 */
export async function withToolCall<T>(
  database: Database,
  { proof, resource, tool, input, idempotencyKey, maxPerMinute, describeFailure }: ToolCallRequest,
  work: (call: RunningToolCall) => Promise<T>,
): Promise<T> {
  const inputHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const result = await database.transaction<{ value: T } | { failure: unknown }>(async (tx) => {
    const { rows } = await tx.query<{ status: string; id: string | null }>(
      `select status, invocation_id as id
       from private.begin_tool_call($1, $2, $3, $4, $5, $6, $7)`,
      [
        proof.keyId,
        proof.secretHash,
        resource,
        tool,
        maxPerMinute,
        idempotencyKey ?? null,
        inputHash,
      ],
    );
    const [begun] = rows;
    if (!begun?.id) {
      // Returned, not thrown, so that the security event is kept.
      return { failure: new ToolRefusal((begun?.status ?? 'unauthorized') as RefusalCode) };
    }
    const finish = (error: string | null) =>
      tx.query('select private.finish_tool_call($1, $2)', [begun.id, error]);
    if (begun.status === 'key_reused') {
      await finish('key_reused');
      return { failure: new ToolRefusal('key_reused') };
    }
    await tx.query('savepoint tool_work');
    try {
      const value = await work(runningCall(tx, begun.id));
      await finish(null);
      return { value };
    } catch (error) {
      const failure = toRefusal(error);
      await tx.query('rollback to savepoint tool_work');
      await finish(describeFailure(failure));
      return { failure };
    }
  });
  if ('failure' in result) throw result.failure;
  return result.value;
}

export interface ReachedStep {
  step: ConnectionStepName;
  clientName: string | null;
  clientVersion: string | null;
  protocolVersion: string | null;
}

/** Notes how far a client got with its credential. Requires the agent_gateway role. */
export async function recordConnectionStep(
  database: Database,
  { keyId, secretHash }: CallerProof,
  resource: string,
  { step, clientName, clientVersion, protocolVersion }: ReachedStep,
): Promise<void> {
  await database.transaction((tx) =>
    tx.query('select private.record_connection_step($1, $2, $3, $4, $5, $6, $7)', [
      keyId,
      secretHash,
      resource,
      step,
      clientName,
      clientVersion,
      protocolVersion,
    ]),
  );
}
