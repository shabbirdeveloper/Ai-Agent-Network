import type { AuthInfo } from '@modelcontextprotocol/server';
import { isAgentToolName } from '@platform/contracts';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { toolCaller } from './authentication.js';
import { TOOLS, scopeOf } from './tools/registry.js';
import type { ToolRunner } from './tools/runner.js';

const toolCall = z.object({
  method: z.literal('tools/call'),
  params: z.object({ name: z.string() }),
});

/**
 * Answers a call to a tool that the caller has no permission for with 403 and the missing scope, as
 * the MCP authorization specification asks. A client can then send its user back to approve more.
 * The SDK would refuse the call too, because the tool is not registered, but without saying why.
 */
export function requireToolPermission(
  runner: ToolRunner,
  resourceMetadataUrl: string | undefined,
): RequestHandler {
  return async (req, res, next) => {
    const call = toolCall.safeParse(req.body);
    const name = call.data?.params.name;
    const auth = (req as { auth?: AuthInfo }).auth;
    const caller = toolCaller(auth);
    if (!isAgentToolName(name) || !caller || caller.scopes.includes(scopeOf(name))) {
      next();
      return;
    }
    const tool = TOOLS.find((candidate) => candidate.name === name);
    // The database refuses the call and records the attempt.
    if (tool && runner.hasDatabase) await runner.run(tool, {}, caller);
    const parts = [
      'error="insufficient_scope"',
      `scope="${scopeOf(name)}"`,
      ...(resourceMetadataUrl ? [`resource_metadata="${resourceMetadataUrl}"`] : []),
    ];
    res
      .status(403)
      .set('WWW-Authenticate', `Bearer ${parts.join(', ')}`)
      .json({
        error: 'insufficient_scope',
        error_description: `This connection does not have the permission ${scopeOf(name)}`,
      });
  };
}
