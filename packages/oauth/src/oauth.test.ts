import { describe, expect, it, vi } from 'vitest';
import {
  checkAuthorizationRequest,
  createClientResolver,
  createMetadataDocumentLoader,
  generateSecret,
  hashSecret,
  isOurResource,
  isPublicAddress,
  isRegisteredRedirectUri,
  parseMetadataDocumentUrl,
  pkceChallenge,
  publicLookup,
  registerClient,
  type FetchedDocument,
} from './index.js';

const ISSUER = 'https://mcp.example.com';
const RESOURCE = `${ISSUER}/mcp`;
const CALLBACK = 'https://app.example.com/callback';
const CLIENT_ID = 'https://app.example.com/oauth/client.json';

const documentFor = (patch: object = {}, cacheControl?: string): FetchedDocument => ({
  body: JSON.stringify({
    client_id: CLIENT_ID,
    client_name: 'Example',
    redirect_uris: [CALLBACK],
    ...patch,
  }),
  cacheControl,
});

function dynamicClientId(redirectUris: string[], name = 'Example'): string {
  const result = registerClient({ client_name: name, redirect_uris: redirectUris });
  if (!result.ok) throw new Error(result.description);
  return result.response.client_id as string;
}

describe('secrets', () => {
  it('hashes only well-formed values of the right kind', () => {
    const { value, hash } = generateSecret('access');
    expect(hashSecret('access', value)).toBe(hash);
    expect(hashSecret('refresh', value)).toBeNull();
    expect(hashSecret('access', `${value}x`)).toBeNull();
    expect(hashSecret('access', '')).toBeNull();
  });

  it('computes the S256 challenge from RFC 7636, appendix B', () => {
    expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
    expect(pkceChallenge('too-short')).toBeNull();
  });
});

describe('redirect addresses', () => {
  it('match exactly, except for the port on loopback hosts', () => {
    const registered = [CALLBACK, 'http://localhost/callback'];
    expect(isRegisteredRedirectUri(CALLBACK, registered)).toBe(true);
    expect(isRegisteredRedirectUri('http://localhost:3118/callback', registered)).toBe(true);
    for (const uri of [
      `${CALLBACK}/`,
      `${CALLBACK}?x=1`,
      'https://app.example.com:8443/callback',
      'https://app.example.com.evil.example/callback',
      'http://localhost:3118/other',
      'http://127.0.0.1:3118/callback',
      'https://localhost:3118/callback',
      'http://localhost:3118/callback#x',
    ]) {
      expect(isRegisteredRedirectUri(uri, registered)).toBe(false);
    }
  });
});

describe('dynamic registration', () => {
  it('returns a client id that resolves to the registered metadata', async () => {
    const id = dynamicClientId([CALLBACK]);
    await expect(createClientResolver()(id)).resolves.toEqual({
      id,
      name: 'Example',
      verifiedHost: null,
      redirectUris: [CALLBACK],
    });
  });

  it.each([
    'http://app.example.com/callback',
    'javascript:alert(1)',
    'cursor://callback',
    'https://user:pass@app.example.com/',
    'https://app.example.com/#fragment',
    'not a url',
  ])('refuses the redirect address %s', (uri) => {
    expect(registerClient({ redirect_uris: [uri] })).toMatchObject({
      ok: false,
      error: 'invalid_redirect_uri',
    });
  });

  it('applies the same rules to client ids that nobody registered', async () => {
    const forge = (payload: unknown) =>
      `dcr1_${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
    const resolve = createClientResolver();
    await expect(resolve(forge(['X', ['javascript:alert(1)']]))).resolves.toBeNull();
    await expect(resolve(forge(['X', []]))).resolves.toBeNull();
    await expect(resolve('dcr1_%%%')).resolves.toBeNull();
    await expect(resolve('unknown')).resolves.toBeNull();
    await expect(resolve(`dcr1_${'a'.repeat(3_000)}`)).resolves.toBeNull();
  });

  it('removes invisible characters from names', async () => {
    const client = await createClientResolver()(
      dynamicClientId([CALLBACK], '\u202eedualC\u200b\n'),
    );
    expect(client?.name).toBe('edualC');
  });
});

describe('client metadata documents', () => {
  it('accepts only plain https addresses with a path and a host name', () => {
    expect(parseMetadataDocumentUrl(CLIENT_ID)?.href).toBe(CLIENT_ID);
    for (const id of [
      'http://app.example.com/client.json',
      'https://app.example.com/',
      'https://app.example.com',
      'https://app.example.com/a/../client.json',
      'https://app.example.com:8443/client.json',
      'https://app.example.com/client.json#x',
      'https://user@app.example.com/client.json',
      'https://127.0.0.1/client.json',
      'https://2130706433/client.json',
      'https://[::1]/client.json',
    ]) {
      expect(parseMetadataDocumentUrl(id), id).toBeNull();
    }
  });

  it('accepts the document that Claude Code publishes', async () => {
    // Copied from https://claude.ai/oauth/claude-code-client-metadata on 2026-12-25.
    const id = 'https://claude.ai/oauth/claude-code-client-metadata';
    const body = JSON.stringify({
      client_id: id,
      client_name: 'Claude Code',
      client_uri: 'https://claude.ai',
      redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      application_type: 'native',
      token_endpoint_auth_method: 'none',
    });
    const load = createMetadataDocumentLoader(() =>
      Promise.resolve({ body, cacheControl: undefined }),
    );
    await expect(createClientResolver(load)(id)).resolves.toMatchObject({
      name: 'Claude Code',
      verifiedHost: 'claude.ai',
    });
  });

  it.each([
    ['a different client_id', documentFor({ client_id: 'https://other.example/client.json' })],
    ['no name', documentFor({ client_name: undefined })],
    ['no redirect addresses', documentFor({ redirect_uris: [] })],
    ['something other than JSON', { body: '<html>', cacheControl: undefined }],
  ])('refuses a document with %s', async (_label, document) => {
    const onError = vi.fn();
    const load = createMetadataDocumentLoader(() => Promise.resolve(document));
    await expect(createClientResolver(load, onError)(CLIENT_ID)).resolves.toBeNull();
    expect(onError).toHaveBeenCalledOnce();
  });

  it('caches documents unless the publisher forbids it', async () => {
    for (const [cacheControl, calls] of [
      [undefined, 1],
      ['max-age=60', 1],
      ['no-store', 2],
      ['max-age=0', 2],
    ] as const) {
      const fetchDocument = vi.fn(() => Promise.resolve(documentFor({}, cacheControl)));
      const resolve = createClientResolver(createMetadataDocumentLoader(fetchDocument));
      await resolve(CLIENT_ID);
      await resolve(CLIENT_ID);
      expect(fetchDocument).toHaveBeenCalledTimes(calls);
    }
  });
});

describe('outgoing requests', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    '::ffff:127.0.0.1',
    '64:ff9b::7f00:1',
    'fe80::1',
    'fd00::1',
    '2002:7f00:1::',
    '2001:db8::1',
    'example.com',
  ])('treats %s as not public', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['1.1.1.1', '160.79.104.10', '2606:4700::1111'])('treats %s as public', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it('refuses names that resolve to this computer', async () => {
    const error = await new Promise((resolve) => {
      publicLookup('localhost', {}, resolve);
    });
    expect(error).toMatchObject({ message: 'host does not resolve to a public address' });
  });
});

describe('authorization requests', () => {
  const valid = {
    client_id: dynamicClientId([CALLBACK]),
    redirect_uri: CALLBACK,
    response_type: 'code',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
    state: 'a b&c',
    resource: RESOURCE,
    scope: 'mcp:connect offline_access',
  };
  const check = (patch: Record<string, string | undefined> = {}, suffix = '') => {
    const parameters = new URLSearchParams();
    for (const [name, value] of Object.entries<string | undefined>({ ...valid, ...patch })) {
      if (value !== undefined) parameters.set(name, value);
    }
    return checkAuthorizationRequest(`${parameters.toString()}${suffix}`, {
      issuer: ISSUER,
      resource: RESOURCE,
      scopes: ['mcp:connect', 'mcp:ping'],
      resolveClient: createClientResolver(),
    });
  };

  it('accepts a valid request and ignores scopes it does not know', async () => {
    await expect(check()).resolves.toMatchObject({
      ok: true,
      request: { redirectUri: CALLBACK, state: 'a b&c', scopes: ['mcp:connect'] },
    });
  });

  it('always includes the scope that connecting needs, and nothing else unasked', async () => {
    const scopes = async (scope?: string) => {
      const result = await check({ scope });
      return result.ok ? result.request.scopes : null;
    };
    expect(await scopes()).toEqual(['mcp:connect']);
    expect(await scopes('mcp:ping')).toEqual(['mcp:connect', 'mcp:ping']);
  });

  it.each([
    ['an unknown client', { client_id: 'nobody' }],
    ['an unregistered redirect address', { redirect_uri: 'https://evil.example/callback' }],
    ['no redirect address', { redirect_uri: undefined }],
  ])('offers no way back for %s', async (_label, patch) => {
    await expect(check(patch)).resolves.toMatchObject({ ok: false, returnTo: null });
  });

  it('refuses repeated parameters', async () => {
    await expect(check({}, '&redirect_uri=https://evil.example')).resolves.toMatchObject({
      ok: false,
      returnTo: null,
    });
  });

  it.each([
    ['invalid_request', { code_challenge: undefined }],
    ['invalid_request', { code_challenge_method: 'plain' }],
    ['unsupported_response_type', { response_type: 'token' }],
    ['invalid_target', { resource: 'https://other.example/mcp' }],
    ['invalid_scope', { scope: 'admin' }],
  ])('reports %s with the state and issuer', async (error, patch) => {
    const result = await check(patch);
    expect(result.ok).toBe(false);
    const returnTo = new URL(result.ok ? '' : (result.returnTo ?? ''));
    expect(Object.fromEntries(returnTo.searchParams)).toEqual({
      error,
      state: 'a b&c',
      iss: ISSUER,
    });
  });

  it('compares the resource without being strict about case or a trailing slash', () => {
    expect(isOurResource(undefined, RESOURCE)).toBe(true);
    expect(isOurResource('HTTPS://MCP.example.com/mcp/', RESOURCE)).toBe(true);
    for (const other of ['https://mcp.example.com', 'https://mcp.example.com/mcp/x', 'mcp', '']) {
      expect(isOurResource(other, RESOURCE)).toBe(false);
    }
  });
});
