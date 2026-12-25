import type { AppEnvironment } from '@platform/config';
import type { AgentScope } from '@platform/contracts';

export const OAUTH_PATHS = {
  authorize: '/connect',
  token: '/oauth/token',
  register: '/oauth/register',
  revoke: '/oauth/revoke',
} as const;

/** The resource that tokens are issued for: the public address of the MCP endpoint. */
export const mcpResource = (mcpOrigin: string) => `${mcpOrigin}/mcp`;

/** Scopes a client can be granted. The ping tool exists only in development. */
export const offeredScopes = (environment: AppEnvironment): AgentScope[] =>
  environment === 'development' ? ['mcp:connect', 'mcp:ping'] : ['mcp:connect'];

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
  /** Origin of the dashboard, where people approve connections. */
  webOrigin: string;
  scopes: AgentScope[];
}

/** Authorization server metadata (RFC 8414). */
export const authorizationServerMetadata = ({
  mcpOrigin,
  webOrigin,
  scopes,
}: ServerMetadataOptions) => ({
  issuer: mcpOrigin,
  authorization_endpoint: `${webOrigin}${OAUTH_PATHS.authorize}`,
  token_endpoint: `${mcpOrigin}${OAUTH_PATHS.token}`,
  registration_endpoint: `${mcpOrigin}${OAUTH_PATHS.register}`,
  revocation_endpoint: `${mcpOrigin}${OAUTH_PATHS.revoke}`,
  scopes_supported: scopes,
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  token_endpoint_auth_methods_supported: ['none'],
  revocation_endpoint_auth_methods_supported: ['none'],
  code_challenge_methods_supported: ['S256'],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
});
