import 'server-only';
import { z } from 'zod';
import { webEnvironment } from './env';

// Long enough for the API to load the metadata of an app that wants to connect.
const TIMEOUT_MS = 8_000;

const errorBody = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

/** An answer that the API gave on purpose. Its message is written for people. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Calls the API as the signed-in person and validates the answer. */
export async function callApi<T extends z.ZodType>(
  accessToken: string,
  schema: T,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<z.output<T>> {
  const response = await fetch(`${webEnvironment().apiUrl}/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) {
    let parsed;
    try {
      parsed = errorBody.safeParse(JSON.parse(text));
    } catch {
      // Not JSON, so not an answer from the API itself.
    }
    if (parsed?.success) throw new ApiError(response.status, parsed.data.error.message);
    throw new Error(`API answered ${response.status}`);
  }
  return schema.parse(text ? JSON.parse(text) : undefined);
}

/** A sentence to show when a call failed. Unexpected errors are logged, not shown. */
export function describeFailure(error: unknown): string {
  if (error instanceof ApiError && error.status < 500) return error.message;
  console.error('API call failed', error);
  return 'That did not work because the API is not responding. Try again shortly.';
}
