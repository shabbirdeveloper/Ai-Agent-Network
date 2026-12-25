export type DatabaseErrorKind = 'forbidden' | 'conflict' | 'not_found' | 'invalid' | 'unavailable';

const KIND_BY_SQLSTATE: Readonly<Record<string, DatabaseErrorKind>> = {
  '42501': 'forbidden',
  '23505': 'conflict',
  '23503': 'not_found',
  P0002: 'not_found',
  '23514': 'invalid',
  '23502': 'invalid',
  '22P02': 'invalid',
  '22001': 'invalid',
};

const UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
  '57P01',
  '57P03',
  '57014',
  '53300',
]);

/** Classifies a database error by code, or returns null when it is not a known one. */
export function classifyDatabaseError(error: unknown): DatabaseErrorKind | null {
  if (!(error instanceof Error)) return null;
  const code = 'code' in error && typeof error.code === 'string' ? error.code : null;
  if (code !== null) {
    if (UNAVAILABLE_CODES.has(code)) return 'unavailable';
    return KIND_BY_SQLSTATE[code] ?? null;
  }
  // pg reports pool checkout timeouts without a code.
  return /timeout exceeded when trying to connect|Connection terminated/.test(error.message)
    ? 'unavailable'
    : null;
}
