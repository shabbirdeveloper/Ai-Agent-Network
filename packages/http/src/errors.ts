import type { ErrorRequestHandler, RequestHandler } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Maps errors thrown by a service's own dependencies to responses. Return null to pass. */
export type ErrorMapper = (error: unknown) => HttpError | null;

const parserErrorSchema = z.object({
  status: z.int().min(400).max(499),
  type: z.string(),
});

function mapCommonError(error: unknown): HttpError | null {
  if (error instanceof HttpError) return error;
  if (error instanceof z.ZodError) {
    const details = error.issues.map(({ path, message }) => ({ field: path.join('.'), message }));
    return new HttpError(400, 'invalid_request', 'The request is not valid.', details);
  }
  const parserError = parserErrorSchema.safeParse(error);
  if (parserError.success) {
    return parserError.data.status === 413
      ? new HttpError(413, 'payload_too_large', 'The request body is too large.')
      : new HttpError(400, 'invalid_body', 'The request body could not be read.');
  }
  if (error instanceof URIError) {
    return new HttpError(400, 'invalid_request', 'The request is not valid.');
  }
  return null;
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'not_found', 'There is nothing at this address.'));
};

/** Sends a consistent error body. Unknown errors are logged and never described to the caller. */
export function errorHandler(mapError?: ErrorMapper): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const known = mapError?.(error) ?? mapCommonError(error);
    if (!known || known.status >= 500) req.log.error({ err: error }, 'request failed');
    const { status, code, message, details } =
      known ?? new HttpError(500, 'internal_error', 'Something went wrong on our side.');
    res.status(status).json({
      error: { code, message, requestId: req.id, ...(details !== undefined && { details }) },
    });
  };
}
