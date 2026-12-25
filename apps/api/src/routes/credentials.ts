import { issueCredentialSchema } from '@platform/contracts';
import { issueCredential, listCredentials, revokeCredential } from '@platform/database';
import { HttpError } from '@platform/http';
import { generateAgentCredential } from '@platform/security';
import { Router } from 'express';
import { z } from 'zod';
import type { UserRoute } from '../user-route.js';

const agentParams = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const credentialParams = agentParams.extend({ credentialId: z.uuid() });

const DAY_MS = 86_400_000;
const PATH = '/organizations/:organizationId/agents/:agentId/credentials';

export function credentialRoutes(userRoute: UserRoute): Router {
  const router = Router();

  router.get(
    PATH,
    userRoute(async ({ req, tx }) => ({
      body: { credentials: await listCredentials(tx, agentParams.parse(req.params)) },
    })),
  );

  router.post(
    PATH,
    userRoute(async ({ req, tx }) => {
      const owner = agentParams.parse(req.params);
      const { name, scopes, expiresInDays } = issueCredentialSchema.parse(req.body);
      const { token, keyId, secretHash } = generateAgentCredential();
      const expiresAt = new Date(Date.now() + expiresInDays * DAY_MS);
      const id = await issueCredential(tx, owner, { name, keyId, secretHash, scopes, expiresAt });
      // The only response that ever contains the token.
      return {
        status: 201,
        body: {
          credential: { id, keyId, name, scopes, expiresAt: expiresAt.toISOString() },
          token,
        },
      };
    }),
  );

  router.delete(
    `${PATH}/:credentialId`,
    userRoute(async ({ req, tx }) => {
      const { credentialId, ...owner } = credentialParams.parse(req.params);
      if (!(await revokeCredential(tx, owner, credentialId))) {
        throw new HttpError(404, 'not_found', 'That credential does not exist.');
      }
      return { status: 204 };
    }),
  );

  return router;
}
