import { McpServer, type AuthInfo } from '@modelcontextprotocol/server';
import type { AppEnvironment } from '@platform/config';
import type { AgentScope } from '@platform/contracts';
import { z } from 'zod';

const SERVER_INFO = { name: 'agent-platform', version: '0.1.0' };

const hasScope = (auth: AuthInfo | undefined, scope: AgentScope) =>
  auth?.scopes.includes(scope) === true;

function registerPing(server: McpServer) {
  server.registerTool(
    'ping',
    {
      title: 'Ping',
      description:
        'Checks that this client can reach and authenticate to the server. Development only.',
      inputSchema: z.strictObject({
        nonce: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,64}$/)
          .optional()
          .describe('Optional value that is returned unchanged'),
      }),
      outputSchema: z.object({
        reply: z.literal('pong'),
        serverTime: z.iso.datetime(),
        nonce: z.string().optional(),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    ({ nonce }) => {
      const result = {
        reply: 'pong' as const,
        serverTime: new Date().toISOString(),
        ...(nonce !== undefined && { nonce }),
      };
      return {
        structuredContent: result,
        content: [{ type: 'text', text: JSON.stringify(result) }],
      };
    },
  );
}

/**
 * Builds the server for one request. Tools are registered per caller, so a tool the credential has
 * no scope for is neither listed nor callable.
 */
export function buildMcpServer(environment: AppEnvironment, auth: AuthInfo | undefined): McpServer {
  const server = new McpServer(SERVER_INFO, { capabilities: { tools: {} } });
  if (environment === 'development' && hasScope(auth, 'mcp:ping')) registerPing(server);
  return server;
}
