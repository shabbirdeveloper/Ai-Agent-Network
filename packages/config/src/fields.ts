import { z } from 'zod';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const port = (fallback: number) =>
  z.coerce.number().int().min(1).max(65535).default(fallback);

export const logLevel = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent'])
  .default('info');

export const trustProxyHops = z.coerce.number().int().min(0).max(5).default(0);

/** An http(s) origin without a path. Plain http is accepted only for loopback hosts. */
export const serviceOrigin = z
  .url({ protocol: /^https?$/, error: 'must be an http(s) URL' })
  .transform((value, context) => {
    const url = new URL(value);
    if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) {
      context.addIssue({ code: 'custom', message: 'must use https unless it points to localhost' });
    }
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
      context.addIssue({
        code: 'custom',
        message: 'must be an origin without path or credentials',
      });
    }
    return url.origin;
  });

export const commaSeparated = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);

/**
 * A Postgres URL that logs in as one specific least-privilege role. Supabase's pooler appends the
 * project reference to the user name (`role.projectref`), so that form is accepted too.
 */
export const postgresUrlForRole = (role: string) =>
  z.string().refine(
    (value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      const user = decodeURIComponent(url.username);
      return (
        (url.protocol === 'postgres:' || url.protocol === 'postgresql:') &&
        (user === role || user.startsWith(`${role}.`))
      );
    },
    { error: `must be a postgres:// URL that logs in as the "${role}" role` },
  );

/** PEM text. Hosting dashboards often store line breaks as the two characters \n. */
export const pemCertificate = z
  .string()
  .transform((value) => value.replaceAll('\\n', '\n'))
  .refine((value) => value.includes('-----BEGIN CERTIFICATE-----'), {
    error: 'must be a PEM certificate',
  });
