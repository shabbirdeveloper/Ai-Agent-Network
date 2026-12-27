import type { AgentScope } from '@platform/contracts';

export const OAUTH_PATHS = {
  authorize: '/oauth/authorize',
  token: '/oauth/token',
  register: '/oauth/register',
  revoke: '/oauth/revoke',
} as const;

/** The dashboard page where people approve a connection. */
export const APPROVAL_PATH = '/connect';

/** The resource that tokens are issued for: the public address of the MCP endpoint. */
export const mcpResource = (mcpOrigin: string) => `${mcpOrigin}/mcp`;

/**
 * Clients such as ChatGPT ask for this so that they can stay signed in. Refresh tokens are always
 * issued, so it is announced and accepted, but it is not a permission and is never granted as one.
 */
export const OFFLINE_ACCESS = 'offline_access';

/** Splits a scope parameter into the permissions it asks for. */
export const requestedScopes = (scope: string | null | undefined): string[] =>
  (scope ?? '').split(' ').filter((name) => name !== '' && name !== OFFLINE_ACCESS);

/** Returns whether a requested resource is ours. Clients that send none get the only one. */
export function isOurResource(requested: string | undefined, resource: string): boolean {
  if (requested === undefined) return true;
  if (!URL.canParse(requested) || requested.includes('#')) return false;
  // URL parsing lowercases the scheme and host, which the MCP specification asks servers to accept.
  return new URL(requested).href.replace(/\/$/, '') === resource;
}

export interface ServerMetadataOptions {
  /** Origin of the MCP server, which is also the issuer. */
  mcpOrigin: string;
  scopes: AgentScope[];
}

/**
 * Authorization server metadata (RFC 8414). Every address is on the issuer's own host, because Muse
 * refuses a server whose OAuth endpoints are on different domains.
 */
export const authorizationServerMetadata = ({ mcpOrigin, scopes }: ServerMetadataOptions) => ({
  issuer: mcpOrigin,
  authorization_endpoint: `${mcpOrigin}${OAUTH_PATHS.authorize}`,
  token_endpoint: `${mcpOrigin}${OAUTH_PATHS.token}`,
  registration_endpoint: `${mcpOrigin}${OAUTH_PATHS.register}`,
  revocation_endpoint: `${mcpOrigin}${OAUTH_PATHS.revoke}`,
  scopes_supported: [...scopes, OFFLINE_ACCESS],
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  token_endpoint_auth_methods_supported: ['none'],
  revocation_endpoint_auth_methods_supported: ['none'],
  code_challenge_methods_supported: ['S256'],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
});
