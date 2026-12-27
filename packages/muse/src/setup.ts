import { endpointProblem as findEndpointProblem } from '@platform/integration';
import type { MuseAuthMethod } from './authentication.js';

export { EXPECTED_MESSAGE, TEST_PROMPTS } from '@platform/integration';

/** Why Muse could not reach an address, or null when nothing speaks against it. */
export const endpointProblem = (endpoint: string): string | null =>
  findEndpointProblem(endpoint, { name: 'Muse', vendor: 'Meta' });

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
