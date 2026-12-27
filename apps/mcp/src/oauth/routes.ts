import { mcpAuthMetadataRouter } from '@modelcontextprotocol/express';
import type { AgentScope } from '@platform/contracts';
import { limitRequests } from '@platform/http';
import {
  APPROVAL_PATH,
  MAX_CLIENT_ID_LENGTH,
  OAUTH_PATHS,
  authorizationServerMetadata,
  mcpResource,
  registerClient,
} from '@platform/oauth';
import express, { Router, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { OAuthService } from './service.js';

export interface OAuthOptions {
  mcpOrigin: string;
  /** Origin of the dashboard, where people approve connections. */
  webOrigin: string;
  scopes: AgentScope[];
  service: OAuthService;
}

const text = z.string().min(1).max(2_048);
const clientId = z.string().min(1).max(MAX_CLIENT_ID_LENGTH);

// Unknown parameters are ignored, as OAuth requires. Repeated ones arrive as arrays and fail.
const tokenRequestSchema = z.discriminatedUnion('grant_type', [
  z.object({
    grant_type: z.literal('authorization_code'),
    client_id: clientId,
    code: text,
    redirect_uri: text,
    code_verifier: text,
    resource: text.optional(),
  }),
  z.object({
    grant_type: z.literal('refresh_token'),
    client_id: clientId,
    refresh_token: text,
    resource: text.optional(),
    scope: text.optional(),
  }),
]);
const grantTypeSchema = z.object({ grant_type: z.string() });
const revocationSchema = z.object({ token: text, client_id: clientId });

const sendError = (res: Response, error: string, description?: string) =>
  res.status(400).json({ error, ...(description && { error_description: description }) });

const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** The client's side of OAuth: discovery, registration, tokens and revocation. */
export function oauthRoutes(
  { mcpOrigin, webOrigin, scopes, service }: OAuthOptions,
  requestsPerMinute: number,
): Router {
  const router = Router();
  router.use(
    mcpAuthMetadataRouter({
      oauthMetadata: authorizationServerMetadata({ mcpOrigin, scopes }),
      resourceServerUrl: new URL(mcpResource(mcpOrigin)),
      scopesSupported: scopes,
    }),
  );

  // People approve on the dashboard, where they are signed in. Only the query comes from the request,
  // so this cannot send anyone to another site. The API checks the query before showing a request.
  router.get(OAUTH_PATHS.authorize, limitRequests(requestsPerMinute), noStore, (req, res) => {
    const queryStart = req.originalUrl.indexOf('?');
    const query = queryStart === -1 ? '' : req.originalUrl.slice(queryStart);
    res.redirect(302, `${webOrigin}${APPROVAL_PATH}${query}`);
  });

  const form = express.urlencoded({ extended: false, limit: '16kb' });

  router.post(
    OAUTH_PATHS.token,
    limitRequests(requestsPerMinute),
    noStore,
    form,
    async (req, res) => {
      const parsed = tokenRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        const grantType = grantTypeSchema.safeParse(req.body).data?.grant_type;
        const unsupported =
          grantType !== undefined && !['authorization_code', 'refresh_token'].includes(grantType);
        sendError(res, unsupported ? 'unsupported_grant_type' : 'invalid_request');
        return;
      }
      const input = parsed.data;
      const result =
        input.grant_type === 'authorization_code'
          ? await service.exchange({
              code: input.code,
              clientId: input.client_id,
              redirectUri: input.redirect_uri,
              codeVerifier: input.code_verifier,
              resource: input.resource,
            })
          : await service.refresh({
              refreshToken: input.refresh_token,
              clientId: input.client_id,
              resource: input.resource,
              scope: input.scope,
            });
      if ('error' in result) sendError(res, result.error);
      else res.json(result);
    },
  );

  router.post(
    OAUTH_PATHS.register,
    limitRequests(requestsPerMinute),
    noStore,
    express.json({ limit: '16kb' }),
    (req, res) => {
      const result = registerClient(req.body);
      if (result.ok) res.status(201).json(result.response);
      else sendError(res, result.error, result.description);
    },
  );

  router.post(
    OAUTH_PATHS.revoke,
    limitRequests(requestsPerMinute),
    noStore,
    form,
    async (req, res) => {
      const parsed = revocationSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 'invalid_request');
        return;
      }
      await service.revoke(parsed.data.token, parsed.data.client_id);
      // The same answer for unknown tokens, as RFC 7009 requires.
      res.status(200).end();
    },
  );

  return router;
}
