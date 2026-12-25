import type { AuthInfo } from '@modelcontextprotocol/server';
import type { ConnectionStepName } from '@platform/contracts';
import type { CallerProof, ReachedStep } from '@platform/database';
import { clientNameSchema } from '@platform/oauth';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { toolCaller } from './authentication.js';

export type StepRecorder = (proof: CallerProof, reached: ReachedStep) => Promise<void>;

/** The 2025 protocols open with initialize, the 2026 protocol with server/discover. */
const STEPS: Readonly<Record<string, ConnectionStepName>> = {
  initialize: 'initialized',
  'server/discover': 'initialized',
  'tools/list': 'tools_listed',
};

const PROTOCOL_KEY = 'io.modelcontextprotocol/protocolVersion';
const CLIENT_KEY = 'io.modelcontextprotocol/clientInfo';

const optionalText = (maximum: number) =>
  clientNameSchema
    .transform((text) => text.slice(0, maximum))
    .nullable()
    .catch(null)
    .default(null);
const clientInfo = z
  .object({ name: optionalText(80), version: optionalText(40) })
  .catch({ name: null, version: null });

const requestSchema = z.object({
  method: z.string(),
  params: z
    .object({
      clientInfo: clientInfo.optional(),
      protocolVersion: optionalText(40),
      _meta: z
        .object({ [CLIENT_KEY]: clientInfo.optional(), [PROTOCOL_KEY]: optionalText(40) })
        .optional()
        .catch(undefined),
    })
    .optional()
    .catch(undefined),
});

/** Reads the step from a request body. Everything the client says about itself is cleaned text. */
export function reachedStep(body: unknown): ReachedStep | null {
  const request = requestSchema.safeParse(body);
  if (!request.success || !Object.hasOwn(STEPS, request.data.method)) return null;
  const step = STEPS[request.data.method];
  if (!step) return null;
  const { params } = request.data;
  const client = params?.clientInfo ?? params?._meta?.[CLIENT_KEY];
  return {
    step,
    clientName: client?.name ?? null,
    clientVersion: client?.version ?? null,
    protocolVersion: params?.protocolVersion ?? params?._meta?.[PROTOCOL_KEY] ?? null,
  };
}

/** Records how far a client got. The record is only information, so a failure stops nothing. */
export function recordConnectionSteps(record: StepRecorder): RequestHandler {
  return async (req, _res, next) => {
    const reached = reachedStep(req.body);
    const caller = toolCaller((req as { auth?: AuthInfo }).auth);
    if (reached && caller && !caller.local) {
      try {
        await record(caller.proof, reached);
      } catch (error) {
        req.log.warn({ err: error }, 'could not record a connection step');
      }
    }
    next();
  };
}
