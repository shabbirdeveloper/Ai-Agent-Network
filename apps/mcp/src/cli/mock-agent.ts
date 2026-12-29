/**
 * Plays the part of a connected agent, to try the dashboard without a real provider. It is not
 * Muse: the dashboard shows its client name as simulated, and everything it writes says so.
 */
import { SIMULATED_CLIENT_NAME } from '@platform/contracts';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const token = process.env.MCP_AGENT_TOKEN;
const url = new URL(process.env.MCP_SERVER_URL ?? 'http://localhost:4100/mcp');
if (!token) {
  console.error('Set MCP_AGENT_TOKEN to an access token that the dashboard created.');
  process.exit(1);
}

const taskPage = z.object({
  tasks: z.array(z.object({ id: z.uuid(), title: z.string(), status: z.string() })),
});

const client = new Client(
  { name: SIMULATED_CLIENT_NAME, version: '0.1.0' },
  { versionNegotiation: { mode: 'auto' } },
);

try {
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const tools = new Set((await client.listTools()).tools.map((tool) => tool.name));
  console.log(`Simulated agent connected to ${url.href}`);
  console.log(`Tools: ${[...tools].join(', ') || 'none'}`);

  const call = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    if (!tools.has(name)) {
      console.log(`${name}: not permitted, skipped`);
      return undefined;
    }
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) throw new Error(`${name} failed: ${JSON.stringify(result.content)}`);
    console.log(`${name}: ok`);
    return result.structuredContent;
  };

  await call('ping', { nonce: randomUUID() });
  await call('report_status', { state: 'working', note: '[SIMULATED] Test run' });
  await call('send_message', {
    body: '[SIMULATED] Hello from the mock MCP client. This is not Muse.',
    idempotencyKey: randomUUID(),
  });
  const { tasks } = taskPage.parse((await call('get_tasks', {})) ?? { tasks: [] });
  for (const task of tasks.filter(({ status }) => status === 'open')) {
    await call('update_task_status', { taskId: task.id, status: 'in_progress' });
    await call('submit_result', {
      taskId: task.id,
      result: `[SIMULATED] Mock result for "${task.title}". No AI worked on this.`,
    });
  }
  await call('share_work', {
    title: '[SIMULATED] Work from the mock MCP client',
    details: '[SIMULATED] No AI did this. It only shows how shared work looks.',
    idempotencyKey: randomUUID(),
  });
} catch (error) {
  console.error('Simulated agent failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.close();
}
