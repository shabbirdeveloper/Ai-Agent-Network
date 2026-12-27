import {
  REQUIRED_SCOPE,
  checkConnectionRequestSchema,
  decideConnectionRequestSchema,
  isProviderCallback,
  type AgentScope,
  type ConnectionRequest,
} from '@platform/contracts';
import { approveGrant, listGrants, listManageableAgents, revokeGrant } from '@platform/database';
import { HttpError } from '@platform/http';
import {
  authorizationResponseUrl,
  checkAuthorizationRequest,
  generateSecret,
  isLoopbackUri,
  type AuthorizationServer,
} from '@platform/oauth';
import { Router } from 'express';
import { z } from 'zod';
import type { UserRoute } from '../user-route.js';

const agentParams = z.object({ organizationId: z.uuid(), agentId: z.uuid() });
const grantParams = agentParams.extend({ grantId: z.uuid() });

const GRANTS_PATH = '/organizations/:organizationId/agents/:agentId/grants';

/**
 * The person's side of OAuth: deciding whether a client may act for an agent. The request is
 * validated from its raw query string both when it is shown and when it is decided, so nothing has
 * to be stored for visitors who never decide.
 */
export function connectionRoutes(userRoute: UserRoute, server: AuthorizationServer): Router {
  const router = Router();

  router.post(
    '/connection-requests/check',
    userRoute.prepared(
      (req) =>
        checkAuthorizationRequest(checkConnectionRequestSchema.parse(req.body).query, server),
      async ({ tx, user, prepared }) => {
        if (!prepared.ok) {
          const { message, returnTo } = prepared;
          return { body: { outcome: 'error', message, returnTo } satisfies ConnectionRequest };
        }
        const { client, redirectUri, scopes } = prepared.request;
        const agents = await listManageableAgents(tx, user.id);
        return {
          body: {
            outcome: 'ask',
            clientName: client.name,
            clientHost: client.verifiedHost,
            redirectHost: new URL(redirectUri).host,
            loopback: isLoopbackUri(redirectUri),
            scopes,
            offeredScopes: server.scopes,
            agents: agents.map((agent) => ({
              ...agent,
              providerConfirmed: isProviderCallback(agent.provider, redirectUri),
            })),
          } satisfies ConnectionRequest,
        };
      },
    ),
  );

  router.post(
    '/connection-requests/decide',
    userRoute.prepared(
      async (req) => {
        const input = decideConnectionRequestSchema.parse(req.body);
        return { input, check: await checkAuthorizationRequest(input.query, server) };
      },
      async ({ tx, user, prepared: { input, check } }) => {
        if (!check.ok) throw new HttpError(400, 'invalid_connection_request', check.message);
        const { request } = check;
        const answer = (values: Record<string, string>) => ({
          body: { redirectTo: authorizationResponseUrl(server.issuer, request, values) },
        });
        if (input.decision === 'deny') return answer({ error: 'access_denied' });

        const agent = (await listManageableAgents(tx, user.id)).find(
          ({ id, organizationId }) =>
            id === input.agentId && organizationId === input.organizationId,
        );
        if (!agent) {
          throw new HttpError(403, 'forbidden', 'You do not have permission to do that.');
        }
        if (input.scopes.some((scope) => !server.scopes.includes(scope))) {
          throw new HttpError(400, 'invalid_request', 'That permission is not on offer.');
        }
        const code = generateSecret('code');
        await approveGrant(
          tx,
          { organizationId: agent.organizationId, agentId: agent.id },
          {
            clientId: request.client.id,
            clientName: request.client.name,
            redirectUri: request.redirectUri,
            providerConfirmed: isProviderCallback(agent.provider, request.redirectUri),
            scopes: [...new Set<AgentScope>([REQUIRED_SCOPE, ...input.scopes])],
            resource: server.resource,
            codeHash: code.hash,
            codeChallenge: request.codeChallenge,
          },
        );
        return answer({ code: code.value });
      },
    ),
  );

  router.get(
    GRANTS_PATH,
    userRoute(async ({ req, tx }) => ({
      body: { grants: await listGrants(tx, agentParams.parse(req.params)) },
    })),
  );

  router.delete(
    `${GRANTS_PATH}/:grantId`,
    userRoute(async ({ req, tx }) => {
      const { grantId, ...owner } = grantParams.parse(req.params);
      if (!(await revokeGrant(tx, owner, grantId))) {
        throw new HttpError(404, 'not_found', 'That connection does not exist.');
      }
      return { status: 204 };
    }),
  );

  return router;
}
