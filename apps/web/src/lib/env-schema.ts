import {
  appEnvironmentSchema,
  appLogo,
  appName,
  parseEnvironment,
  serviceOrigin,
} from '@platform/config';
import { z } from 'zod';

/** True for keys that bypass row level security: sb_secret_ keys and service_role tokens. */
function isPrivilegedKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const payload = key.split('.')[1];
  if (!payload) return false;
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return (
      typeof claims === 'object' && claims !== null && 'role' in claims && claims.role !== 'anon'
    );
  } catch {
    return false;
  }
}

const schema = z
  .object({
    APP_ENV: appEnvironmentSchema,
    APP_NAME: appName,
    APP_LOGO: appLogo,
    SUPABASE_URL: serviceOrigin.optional(),
    SUPABASE_PUBLISHABLE_KEY: z
      .string()
      .refine((key) => !isPrivilegedKey(key), {
        error: 'must be a publishable or anon key, never a secret or service_role key',
      })
      .optional(),
    API_URL: serviceOrigin.optional(),
    MCP_URL: serviceOrigin.optional(),
  })
  .superRefine((env, context) => {
    if (env.APP_ENV !== 'development') {
      for (const name of [
        'SUPABASE_URL',
        'SUPABASE_PUBLISHABLE_KEY',
        'API_URL',
        'MCP_URL',
      ] as const) {
        if (env[name] === undefined) {
          context.addIssue({ code: 'custom', path: [name], message: `required in ${env.APP_ENV}` });
        }
      }
    } else if (!env.SUPABASE_URL !== !env.SUPABASE_PUBLISHABLE_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_URL'],
        message: 'set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY together, or neither',
      });
    }
  })
  .transform(
    ({
      APP_ENV,
      APP_NAME,
      APP_LOGO,
      SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY,
      API_URL,
      MCP_URL,
    }) => ({
      appEnvironment: APP_ENV,
      appName: APP_NAME,
      /** Path of the logo, or null when the product has none. */
      appLogo: APP_LOGO,
      /** No browser code reads the session, so page scripts never get access to it. */
      sessionCookie: {
        httpOnly: true,
        secure: APP_ENV !== 'development',
        sameSite: 'lax' as const,
        path: '/',
      },
      supabase:
        SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
          ? { url: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY }
          : null,
      apiUrl: API_URL ?? 'http://localhost:4000',
      mcpUrl: MCP_URL ?? 'http://localhost:4100',
    }),
  );

export type WebEnvironment = z.output<typeof schema>;

export const readWebEnvironment = (
  raw: Readonly<Record<string, string | undefined>>,
): WebEnvironment => parseEnvironment('web', schema, raw);
