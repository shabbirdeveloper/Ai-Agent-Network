import {
  authenticateAccessToken,
  exchangeCode,
  refreshGrant,
  revokeToken,
  type Database,
  type IssuedAccess,
} from '@platform/database';
import {
  generateSecret,
  hashSecret,
  isOurResource,
  pkceChallenge,
  requestedScopes,
} from '@platform/oauth';
import type { AccessTokenVerifier } from '../authentication.js';

export type TokenErrorCode = 'invalid_grant' | 'invalid_scope' | 'invalid_target';

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

type TokenResult = TokenResponse | { error: TokenErrorCode };

export interface OAuthService extends AccessTokenVerifier {
  exchange(input: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
    resource: string | undefined;
  }): Promise<TokenResult>;
  refresh(input: {
    refreshToken: string;
    clientId: string;
    resource: string | undefined;
    scope: string | undefined;
  }): Promise<TokenResult>;
  revoke(token: string, clientId: string): Promise<void>;
}

/** Issues and checks tokens. All rules about grants live in the database functions it calls. */
export function createOAuthService(database: Database, resource: string): OAuthService {
  const newTokens = () => {
    const access = generateSecret('access');
    const refresh = generateSecret('refresh');
    const respond = ({ scopes, expiresAt }: IssuedAccess): TokenResponse => ({
      access_token: access.value,
      token_type: 'Bearer',
      expires_in: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1_000)),
      refresh_token: refresh.value,
      scope: scopes.join(' '),
    });
    return { hashes: { accessHash: access.hash, refreshHash: refresh.hash }, respond };
  };

  return {
    async exchange({ code, clientId, redirectUri, codeVerifier, resource: requested }) {
      if (!isOurResource(requested, resource)) return { error: 'invalid_target' };
      const codeHash = hashSecret('code', code);
      const codeChallenge = pkceChallenge(codeVerifier);
      if (!codeHash || !codeChallenge) return { error: 'invalid_grant' };
      const { hashes, respond } = newTokens();
      const issued = await exchangeCode(
        database,
        { codeHash, clientId, redirectUri, codeChallenge, resource },
        hashes,
      );
      return issued ? respond(issued) : { error: 'invalid_grant' };
    },

    async refresh({ refreshToken, clientId, resource: requested, scope }) {
      if (!isOurResource(requested, resource)) return { error: 'invalid_target' };
      const refreshHash = hashSecret('refresh', refreshToken);
      if (!refreshHash) return { error: 'invalid_grant' };
      const scopes = requestedScopes(scope);
      const { hashes, respond } = newTokens();
      const issued = await refreshGrant(
        database,
        { refreshHash, clientId, resource, scopes: scopes.length > 0 ? scopes : null },
        hashes,
      );
      if (issued === 'scope_exceeded') return { error: 'invalid_scope' };
      return issued ? respond(issued) : { error: 'invalid_grant' };
    },

    async revoke(token, clientId) {
      const hash = hashSecret('refresh', token) ?? hashSecret('access', token);
      if (hash) await revokeToken(database, hash, clientId);
    },

    async authenticate(token) {
      const hash = hashSecret('access', token);
      return hash ? authenticateAccessToken(database, hash, resource) : null;
    },
  };
}
