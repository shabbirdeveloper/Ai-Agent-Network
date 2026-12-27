const CONNECT_PATH = '/connect';
const MAX_LENGTH = 9_000;

/**
 * Returns where to go after sign-in, or null for the default page. Only the approval page is
 * accepted, so a crafted link cannot use sign-in to send someone to another site.
 */
export function connectReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return null;
  if (!value.startsWith(`${CONNECT_PATH}?`)) return null;
  const { pathname, search } = new URL(value, 'http://localhost');
  return pathname === CONNECT_PATH ? `${CONNECT_PATH}${search}` : null;
}
