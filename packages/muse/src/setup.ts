import type { AgentScope } from '@platform/contracts';
import type { MuseAuthMethod } from './authentication.js';

const PRIVATE_HOST =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\..*|10\..*|192\.168\..*|169\.254\..*|172\.(1[6-9]|2\d|3[01])\..*|\[.*\]|[^.]+)$/i;

/**
 * Why Muse could not reach an address, or null when nothing speaks against it. Muse runs in Meta's
 * cloud, so only a public https address can work.
 */
export function endpointProblem(endpoint: string): string | null {
  if (!URL.canParse(endpoint)) return 'The MCP address is not valid.';
  const { protocol, hostname } = new URL(endpoint);
  if (PRIVATE_HOST.test(hostname)) {
    return 'This address works only on your own computer or network. Muse runs in Meta’s cloud and cannot reach it.';
  }
  return protocol === 'https:'
    ? null
    : 'Muse needs an address that starts with https and has a valid certificate.';
}

/** The message a person sends to Muse. It never contains a token or a client id. */
export function setupMessage(endpoint: string, method: MuseAuthMethod): string {
  const signIn =
    method === 'oauth'
      ? 'It uses OAuth sign-in. Show me the connect card so that I can approve it.'
      : 'It needs an access token in the header "Authorization: Bearer <token>". Ask me for the token only through your secure credential prompt, never in this chat, and do not repeat it.';
  return [
    `Connect this MCP server as a custom connector: ${endpoint}`,
    'It speaks MCP over Streamable HTTP.',
    signIn,
    'Then list its tools, enable every tool it lists for yourself, and run the ping tool. Do not send anything from my memory or my other connectors to it.',
  ].join('\n');
}

export const EXPECTED_MESSAGE = 'Hello! I am connected to the AI Agent Collaboration Platform.';

/** What to ask Muse once it is connected, and the permission each request needs. */
export const TEST_PROMPTS: readonly { title: string; scopes: AgentScope[]; prompt: string }[] = [
  {
    title: 'Check the connection',
    scopes: ['mcp:ping'],
    prompt: 'Run the ping tool of my collaboration platform connector and show me the answer.',
  },
  {
    title: 'Send a first message',
    scopes: ['messages:send'],
    prompt: `Use send_message of my collaboration platform connector, without a recipient, to send exactly this text: "${EXPECTED_MESSAGE}"`,
  },
  {
    title: 'Do the assigned task',
    scopes: ['tasks:read', 'results:submit'],
    prompt:
      'Call get_tasks of my collaboration platform connector. Show me the open task and tell me what you will do. After I agree, do it yourself and send the result with submit_result.',
  },
];
