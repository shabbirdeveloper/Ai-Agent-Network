import type { AgentScope } from '@platform/contracts';
import { z } from 'zod';
import type { ClientResolver, OAuthClient } from './clients.js';
import { isRegisteredRedirectUri } from './redirect-uris.js';
import { isOurResource, requestedScopes } from './server-metadata.js';

export interface AuthorizationServer {
  issuer: string;
  resource: string;
  /** Scopes on offer. The first one is always granted, because nothing works without it. */
  scopes: AgentScope[];
  resolveClient: ClientResolver;
}

export interface AuthorizationRequest {
  client: OAuthClient;
  redirectUri: string;
  state: string | undefined;
  codeChallenge: string;
  /** What the client asked for. The person decides what it gets. */
  scopes: AgentScope[];
}

export type AuthorizationCheck =
  | { ok: true; request: AuthorizationRequest }
  /** returnTo carries the error back to the client. It is null when no address can be trusted. */
  | { ok: false; message: string; returnTo: string | null };

/** Builds the address that returns an answer to the client, including the issuer (RFC 9207). */
export function authorizationResponseUrl(
  issuer: string,
  { redirectUri, state }: { redirectUri: string; state?: string | undefined },
  answer: Readonly<Record<string, string>>,
): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(answer)) url.searchParams.set(name, value);
  if (state !== undefined) url.searchParams.set('state', state);
  url.searchParams.set('iss', issuer);
  return url.href;
}

const parametersSchema = z.object({
  response_type: z.literal('code'),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.literal('S256'),
  state: z.string().max(2_048).optional(),
});

/** Validates an authorization request from its raw query string. */
export async function checkAuthorizationRequest(
  query: string,
  { issuer, resource, scopes: offered, resolveClient }: AuthorizationServer,
): Promise<AuthorizationCheck> {
  const parameters = new URLSearchParams(query);
  const refuse = (message: string): AuthorizationCheck => ({ ok: false, message, returnTo: null });

  const names = [...parameters.keys()];
  if (new Set(names).size !== names.length) {
    return refuse('The app sent the same parameter more than once.');
  }
  const clientId = parameters.get('client_id');
  const redirectUri = parameters.get('redirect_uri');
  if (!clientId || !redirectUri) {
    return refuse('This link is incomplete. Start again from the app you want to connect.');
  }
  const client = await resolveClient(clientId);
  if (!client) return refuse('The app that sent you here could not be identified.');
  if (!isRegisteredRedirectUri(redirectUri, client.redirectUris)) {
    return refuse('The app asked to send you to an address it has not registered.');
  }

  const state = parameters.get('state') ?? undefined;
  const fail = (error: string, message: string): AuthorizationCheck => ({
    ok: false,
    message,
    returnTo: authorizationResponseUrl(issuer, { redirectUri, state }, { error }),
  });

  const parsed = parametersSchema.safeParse(Object.fromEntries(parameters));
  if (!parsed.success) {
    return parameters.get('response_type') !== 'code' && parameters.has('response_type')
      ? fail('unsupported_response_type', 'The app asked for a kind of sign-in we do not support.')
      : fail('invalid_request', 'The app sent a sign-in request that is not valid.');
  }
  if (!isOurResource(parameters.get('resource') ?? undefined, resource)) {
    return fail('invalid_target', 'The app asked for access to a different server.');
  }

  const requested = requestedScopes(parameters.get('scope'));
  const known = offered.filter((scope) => requested.includes(scope));
  if (requested.length > 0 && known.length === 0) {
    return fail('invalid_scope', 'The app asked for permissions that do not exist here.');
  }
  return {
    ok: true,
    request: {
      client,
      redirectUri,
      state,
      codeChallenge: parsed.data.code_challenge,
      scopes: [...new Set([...offered.slice(0, 1), ...known])],
    },
  };
}
