import { isIP } from 'node:net';
import { z } from 'zod';
import type { OAuthClient } from './clients.js';
import { clientNameSchema } from './client-name.js';
import { fetchPublicJson, type FetchedDocument } from './public-fetch.js';
import { redirectUriSchema } from './redirect-uris.js';

export type FetchDocument = (url: URL) => Promise<FetchedDocument>;

const DEFAULT_CACHE_SECONDS = 300;
const MAX_CACHE_SECONDS = 3_600;
const MAX_CACHED = 200;

const documentSchema = z.looseObject({
  client_id: z.string(),
  client_name: clientNameSchema,
  redirect_uris: z.array(z.string()).min(1).max(100),
});

/** Returns the URL when a client id is an acceptable metadata document address. */
export function parseMetadataDocumentUrl(clientId: string): URL | null {
  if (!clientId.startsWith('https://') || !URL.canParse(clientId)) return null;
  const url = new URL(clientId);
  const acceptable =
    // Rejects dot segments, default ports and other spellings of the same address.
    url.href === clientId &&
    url.pathname !== '/' &&
    !url.username &&
    !url.password &&
    !url.port &&
    !url.hash &&
    isIP(url.hostname.replace(/^\[|\]$/g, '')) === 0;
  return acceptable ? url : null;
}

function cacheSeconds(cacheControl: string | undefined): number {
  if (/\bno-(store|cache)\b/i.test(cacheControl ?? '')) return 0;
  const maxAge = /\bmax-age=(\d{1,9})\b/i.exec(cacheControl ?? '')?.[1];
  return Math.min(maxAge ? Number(maxAge) : DEFAULT_CACHE_SECONDS, MAX_CACHE_SECONDS);
}

/** Loads clients that identify themselves with the address of a metadata document. */
export function createMetadataDocumentLoader(fetchDocument: FetchDocument = fetchPublicJson) {
  const cache = new Map<string, { client: OAuthClient; expiresAt: number }>();

  return async (url: URL): Promise<OAuthClient> => {
    const cached = cache.get(url.href);
    if (cached && cached.expiresAt > Date.now()) return cached.client;

    const { body, cacheControl } = await fetchDocument(url);
    const document = documentSchema.parse(JSON.parse(body));
    if (document.client_id !== url.href) throw new Error('client_id does not match its address');
    const client: OAuthClient = {
      id: url.href,
      name: document.client_name,
      verifiedHost: url.hostname,
      // A document may also list custom schemes for other servers. Those are not usable here.
      redirectUris: document.redirect_uris.filter(
        (uri) => redirectUriSchema.safeParse(uri).success,
      ),
    };

    cache.delete(url.href);
    const lifetime = cacheSeconds(cacheControl);
    if (lifetime > 0) {
      const [oldest] = cache.keys();
      if (cache.size >= MAX_CACHED && oldest !== undefined) cache.delete(oldest);
      cache.set(url.href, { client, expiresAt: Date.now() + lifetime * 1_000 });
    }
    return client;
  };
}
