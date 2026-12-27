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

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** Calls the API as the signed-in person. Throws unless it succeeded. */
async function send(
  accessToken: string,
  method: Method,
  path: string,
  body?: unknown,
): Promise<Response> {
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
  if (response.ok) return response;
  let parsed;
  try {
    parsed = errorBody.safeParse(JSON.parse(await response.text()));
  } catch {
    // Not JSON, so not an answer from the API itself.
  }
  if (parsed?.success) throw new ApiError(response.status, parsed.data.error.message);
  throw new Error(`API answered ${response.status}`);
}

/** The answer of the API as bytes, for sound. */
export const callApiForBytes = async (...request: Parameters<typeof send>): Promise<ArrayBuffer> =>
  (await send(...request)).arrayBuffer();

/** Calls the API as the signed-in person and validates the answer. */
export async function callApi<T extends z.ZodType>(
  accessToken: string,
  schema: T,
  method: Method,
  path: string,
  body?: unknown,
): Promise<z.output<T>> {
  const text = await (await send(accessToken, method, path, body)).text();
  return schema.parse(text ? JSON.parse(text) : undefined);
}

/** A sentence to show when a call failed. Unexpected errors are logged, not shown. */
export function describeFailure(error: unknown): string {
  if (error instanceof ApiError && error.status < 500) return error.message;
  console.error('API call failed', error);
  return 'That did not work because the API is not responding. Try again shortly.';
}
