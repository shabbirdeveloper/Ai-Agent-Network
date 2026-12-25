import { isAgentOf, replaceCredential } from '@platform/database';
import { HttpError } from '@platform/http';
import {
  MUSE_CLIENT_METADATA,
  MUSE_PROVIDER,
  issueMuseCredentialSchema,
  museScopes,
  type MuseOAuthDetails,
} from '@platform/muse';
import { OAUTH_PATHS, registerClient } from '@platform/oauth';
import { generateAgentCredential } from '@platform/security';
import { Router } from 'express';
import { z } from 'zod';
import type { UserRoute } from '../user-route.js';

const agentParams = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const DAY_MS = 86_400_000;

export interface MuseRouteOptions {
  mcpOrigin: string;
  webOrigin: string;
}

/** What is special about connecting Muse. Everything else uses the routes for all agents. */
export function museRoutes(
  userRoute: UserRoute,
  { mcpOrigin, webOrigin }: MuseRouteOptions,
): Router {
  const router = Router();

  const registration = registerClient(MUSE_CLIENT_METADATA);
  if (!registration.ok) throw new Error(registration.description);
  const details: MuseOAuthDetails = {
    clientId: z.string().parse(registration.response.client_id),
    authorizationUrl: `${webOrigin}${OAUTH_PATHS.authorize}`,
    tokenUrl: `${mcpOrigin}${OAUTH_PATHS.token}`,
  };
  router.get(
    '/integrations/muse',
    userRoute(() => Promise.resolve({ body: details })),
  );

  // Issues the first credential, replaces one, or reconnects. Earlier credentials end with it.
  router.post(
    '/organizations/:organizationId/integrations/muse/:agentId/credential',
    userRoute(async ({ req, tx }) => {
      const owner = agentParams.parse(req.params);
      const { choices, expiresInDays } = issueMuseCredentialSchema.parse(req.body);
      if (!(await isAgentOf(tx, owner.organizationId, owner.agentId, MUSE_PROVIDER))) {
        throw new HttpError(404, 'not_found', 'That Muse agent does not exist.');
      }
      const { token, keyId, secretHash } = generateAgentCredential();
      const issued = await replaceCredential(tx, owner, {
        name: 'Muse connection',
        keyId,
        secretHash,
        scopes: choices && museScopes(choices),
        expiresAt: new Date(Date.now() + expiresInDays * DAY_MS),
      });
      if (!issued) {
        throw new HttpError(409, 'conflict', 'Choose the permissions again before you reconnect.');
      }
      // The only response that ever contains the token.
      return { status: 201, body: { token } };
    }),
  );

  return router;
}
