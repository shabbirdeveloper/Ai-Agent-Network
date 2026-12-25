/**
 * Signs in to the MCP server with OAuth, as an outside agent would, and calls connection_info.
 * Tokens stay in memory. The client ends its connection before it exits.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from '@modelcontextprotocol/client';
import { LocalOAuthProvider } from './local-client.js';

const WAIT_MS = 5 * 60_000;
const url = new URL(process.env.MCP_SERVER_URL ?? 'http://localhost:4100/mcp');

let onAnswer: (answer: URLSearchParams) => void;
const answered = new Promise<URLSearchParams>((resolve, reject) => {
  onAnswer = resolve;
  setTimeout(() => {
    reject(new Error('no answer within 5 minutes'));
  }, WAIT_MS).unref();
});
const server = createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url ?? '/', 'http://localhost');
  if (pathname !== '/callback') {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('You can close this tab and return to the terminal.');
  onAnswer(searchParams);
});
await new Promise<void>((resolve) => {
  server.listen(0, '127.0.0.1', resolve);
});

const provider = new LocalOAuthProvider(
  `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`,
);
const newClient = () =>
  new Client({ name: 'local-connect', version: '0.1.0' }, { versionNegotiation: { mode: 'auto' } });
const newTransport = () => new StreamableHTTPClientTransport(url, { authProvider: provider });

async function endConnection() {
  const token = provider.tokens()?.refresh_token;
  const clientId = provider.clientInformation()?.client_id;
  if (!token || !clientId) return;
  await fetch(new URL('/oauth/revoke', url), {
    method: 'POST',
    body: new URLSearchParams({ token, client_id: clientId }),
  });
  console.log('Connection ended.');
}

try {
  const transport = newTransport();
  await newClient()
    .connect(transport)
    .catch((error: unknown) => {
      if (!(error instanceof UnauthorizedError)) throw error;
    });
  if (!provider.authorizationUrl) throw new Error('the server did not ask for sign-in');
  console.log(
    `Open this address and approve the connection:\n\n  ${provider.authorizationUrl.href}\n`,
  );

  const answer = await answered;
  if (answer.get('state') !== provider.state()) throw new Error('the answer has the wrong state');
  await transport.finishAuth(answer);

  const client = newClient();
  await client.connect(newTransport());
  const { tools } = await client.listTools();
  const info = await client.callTool({ name: 'connection_info', arguments: {} });
  console.log(`Connected to ${url.href}`);
  console.log(`Tools: ${tools.map((tool) => tool.name).join(', ')}`);
  console.log('connection_info:', info.structuredContent);
  await client.close();
  if (process.env.KEEP_CONNECTION !== '1') await endConnection();
} catch (error) {
  console.error('Connecting failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  server.close();
}
