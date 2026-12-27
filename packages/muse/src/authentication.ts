import { PROVIDER_CATALOG } from '@platform/contracts';
import { z } from 'zod';
import { MUSE_PROVIDER } from './permissions.js';

/**
 * documented: Meta says so. reported: someone describes a connection that worked with a real Muse.
 * unconfirmed: only guides say so. Sources are in docs/integrations/muse-ai.md.
 */
export type Evidence = 'documented' | 'reported' | 'unconfirmed';

export type MuseAuthMethod = 'oauth' | 'token';

export const MUSE_AUTH_METHODS: Readonly<
  Record<MuseAuthMethod, { label: string; evidence: Evidence; note: string }>
> = {
  oauth: {
    label: 'Sign-in (OAuth)',
    evidence: 'reported',
    note: 'Two people reported in December 2026 that their Muse connected to an MCP server this way. Meta does not document it.',
  },
  token: {
    label: 'Access token',
    evidence: 'unconfirmed',
    note: 'Several guides describe it, but we found no report of it working with a real Muse.',
  },
};

/** For a Muse that asks for a Client ID instead of registering itself. Holds no secret. */
export const MUSE_CLIENT_METADATA = {
  client_name: 'Muse',
  redirect_uris: [...PROVIDER_CATALOG[MUSE_PROVIDER].signInCallbacks],
};

export const museOAuthDetailsSchema = z.object({
  clientId: z.string(),
  authorizationUrl: z.url(),
  tokenUrl: z.url(),
});
export type MuseOAuthDetails = z.infer<typeof museOAuthDetailsSchema>;
