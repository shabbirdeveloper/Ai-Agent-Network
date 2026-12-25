import { readWebEnvironment } from './lib/env-schema';

/** Runs once when the server starts, so bad configuration stops it before any request. */
export function register() {
  readWebEnvironment(process.env);
}
