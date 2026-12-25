/** Connects with the official MCP client, lists tools and calls ping. */
import { randomUUID } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const token = process.env.MCP_AGENT_TOKEN;
const url = new URL(process.env.MCP_SERVER_URL ?? 'http://localhost:4100/mcp');

if (!token) {
  console.error('Set MCP_AGENT_TOKEN first. "pnpm run mcp:dev-credential" creates one.');
  process.exit(1);
}

const client = new Client(
  { name: 'local-ping', version: '0.1.0' },
  { versionNegotiation: { mode: 'auto' } },
);

try {
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const { tools } = await client.listTools();
  const nonce = randomUUID();
  const result = await client.callTool({ name: 'ping', arguments: { nonce } });
  console.log(`Connected to ${url.href} (${client.getProtocolEra() ?? 'unknown'} protocol)`);
  console.log(`Tools: ${tools.map((tool) => tool.name).join(', ') || 'none'}`);
  console.log('ping:', result.structuredContent);
  if (result.isError) process.exitCode = 1;
} catch (error) {
  console.error('Ping failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.close();
}
