import 'server-only';
import { readWebEnvironment, type WebEnvironment } from './env-schema';

let cached: WebEnvironment | undefined;

/** Validated configuration. Server only: importing this from a client component fails the build. */
export function webEnvironment(): WebEnvironment {
  cached ??= readWebEnvironment(process.env);
  return cached;
}
