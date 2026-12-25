import { z } from 'zod';
import { clientNameSchema } from './client-name.js';
import { createMetadataDocumentLoader, parseMetadataDocumentUrl } from './metadata-document.js';
import { redirectUriSchema } from './redirect-uris.js';

export interface OAuthClient {
  id: string;
  /** Untrusted text supplied by the client. */
  name: string;
  /** Host that published the client's metadata, or null when the client only described itself. */
  verifiedHost: string | null;
  redirectUris: string[];
}

export type ClientResolver = (clientId: string) => Promise<OAuthClient | null>;

export const MAX_CLIENT_ID_LENGTH = 2_048;
const DYNAMIC_PREFIX = 'dcr1_';

const registrationSchema = z.object({
  client_name: clientNameSchema.default('Unnamed app'),
  redirect_uris: z.array(redirectUriSchema).min(1).max(5),
  grant_types: z.array(z.string()).max(10).optional(),
  response_types: z.array(z.string()).max(10).optional(),
});

export type RegistrationResult =
  | { ok: true; response: Record<string, unknown> }
  | { ok: false; error: 'invalid_redirect_uri' | 'invalid_client_metadata'; description: string };

/**
 * Dynamic client registration (RFC 7591) without storage. The client id carries the registered
 * metadata itself, as appendix A.5.2 of the RFC describes, so nobody can fill the database with
 * registrations. It is not signed: registration is open and all clients are public, so making up a
 * client id gives nothing that registering would not. People decide on the approval page.
 */
export function registerClient(input: unknown): RegistrationResult {
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) {
    const badRedirect = parsed.error.issues.some((issue) => issue.path[0] === 'redirect_uris');
    return {
      ok: false,
      error: badRedirect ? 'invalid_redirect_uri' : 'invalid_client_metadata',
      description: badRedirect
        ? 'redirect_uris must hold 1 to 5 https addresses, or http addresses on localhost'
        : 'The client metadata is not valid',
    };
  }
  const { client_name: name, redirect_uris: redirectUris } = parsed.data;
  const payload = Buffer.from(JSON.stringify([name, redirectUris])).toString('base64url');
  const clientId = `${DYNAMIC_PREFIX}${payload}`;
  if (clientId.length > MAX_CLIENT_ID_LENGTH) {
    return {
      ok: false,
      error: 'invalid_client_metadata',
      description: 'The client metadata is too long',
    };
  }
  return {
    ok: true,
    response: {
      client_id: clientId,
      client_name: name,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
  };
}

const payloadSchema = z.tuple([clientNameSchema, z.array(redirectUriSchema).min(1).max(5)]);

function readDynamicClient(clientId: string): OAuthClient | null {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(clientId.slice(DYNAMIC_PREFIX.length), 'base64url').toString('utf8'),
    );
    const parsed = payloadSchema.safeParse(payload);
    if (!parsed.success) return null;
    const [name, redirectUris] = parsed.data;
    return { id: clientId, name, verifiedHost: null, redirectUris };
  } catch {
    return null;
  }
}

/** Finds the client behind an id. Returns null for ids that are unknown or cannot be verified. */
export function createClientResolver(
  loadMetadataDocument = createMetadataDocumentLoader(),
  onLoadError: (error: unknown) => void = () => undefined,
): ClientResolver {
  return async (clientId) => {
    if (clientId.length > MAX_CLIENT_ID_LENGTH) return null;
    if (clientId.startsWith(DYNAMIC_PREFIX)) return readDynamicClient(clientId);
    const url = parseMetadataDocumentUrl(clientId);
    if (!url) return null;
    try {
      return await loadMetadataDocument(url);
    } catch (error) {
      onLoadError(error);
      return null;
    }
  };
}
