import { z } from 'zod';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const isLoopbackUri = (uri: string) => LOOPBACK_HOSTS.has(new URL(uri).hostname);

/** The MCP specification allows only https and loopback addresses. Custom schemes are refused. */
export const redirectUriSchema = z
  .string()
  .max(512)
  .refine(
    (value) => {
      if (!URL.canParse(value) || value.includes('#')) return false;
      const url = new URL(value);
      if (url.username || url.password) return false;
      return url.protocol === 'https:' || (url.protocol === 'http:' && isLoopbackUri(value));
    },
    { error: 'must be an https address, or http on localhost, without a fragment' },
  );

/**
 * Compares strings exactly. The one exception is the port of a loopback address, because native
 * apps pick a free port each time (RFC 8252, section 7.3).
 */
export function isRegisteredRedirectUri(uri: string, registered: readonly string[]): boolean {
  if (registered.includes(uri)) return true;
  if (!redirectUriSchema.safeParse(uri).success || !isLoopbackUri(uri)) return false;
  const withoutPort = (value: string) => {
    const url = new URL(value);
    url.port = '';
    return url.href;
  };
  const wanted = withoutPort(uri);
  return registered.some((item) => isLoopbackUri(item) && withoutPort(item) === wanted);
}
