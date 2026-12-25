import { HttpError } from '@platform/http';
import {
  InvalidUserTokenError,
  type AuthenticatedUser,
  type UserTokenVerifier,
} from '@platform/security';
import type { Request } from 'express';

const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]{1,8192})$/i;

const unauthorized = () =>
  new HttpError(401, 'unauthorized', 'Sign in and send a valid access token.');

/** Resolves the signed-in user or throws. There is no path that returns an anonymous user. */
export async function authenticateRequest(
  req: Request,
  verify: UserTokenVerifier | null,
): Promise<AuthenticatedUser> {
  if (!verify) {
    throw new HttpError(
      503,
      'auth_not_configured',
      'Authentication is not configured, so this endpoint is closed.',
    );
  }
  const token = BEARER.exec(req.get('authorization') ?? '')?.[1];
  if (!token) throw unauthorized();
  try {
    return await verify(token);
  } catch (error) {
    if (error instanceof InvalidUserTokenError) throw unauthorized();
    req.log.error({ err: error }, 'could not verify access token');
    throw new HttpError(
      503,
      'auth_unavailable',
      'Sign-in could not be checked. Try again shortly.',
    );
  }
}
