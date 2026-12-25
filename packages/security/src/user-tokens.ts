import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';

export interface AuthenticatedUser {
  id: string;
  /** Verified claims, passed to Postgres so that row level security sees the same identity. */
  claims: Readonly<Record<string, unknown>>;
}

export class InvalidUserTokenError extends Error {
  override readonly name = 'InvalidUserTokenError';
}

export type UserTokenVerifier = (token: string) => Promise<AuthenticatedUser>;

const claimsSchema = z.looseObject({
  sub: z.uuid(),
  role: z.literal('authenticated'),
  is_anonymous: z.literal(false).optional(),
});

/** Errors caused by the token itself. Anything else (such as unreachable keys) is our problem. */
const TOKEN_ERRORS = [
  errors.JWTClaimValidationFailed,
  errors.JWTExpired,
  errors.JWTInvalid,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JOSEAlgNotAllowed,
  errors.JOSENotSupported,
  errors.JWKSNoMatchingKey,
];

/**
 * Verifies Supabase Auth access tokens against the project's published public keys. Only
 * asymmetric algorithms are accepted, so this service never holds a key that could mint tokens.
 */
export function createUserTokenVerifier(
  supabaseUrl: string,
  keys?: JWTVerifyGetKey,
): UserTokenVerifier {
  const issuer = `${supabaseUrl}/auth/v1`;
  const getKey = keys ?? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));

  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, getKey, {
        issuer,
        audience: 'authenticated',
        algorithms: ['ES256', 'RS256'],
        requiredClaims: ['sub', 'exp'],
      });
      const claims = claimsSchema.safeParse(payload);
      if (!claims.success) throw new InvalidUserTokenError('Token claims are not acceptable');
      return { id: claims.data.sub, claims: claims.data };
    } catch (error) {
      if (TOKEN_ERRORS.some((type) => error instanceof type)) {
        throw new InvalidUserTokenError('Token is invalid or expired', { cause: error });
      }
      throw error;
    }
  };
}
