import { DELEGATION_PROMPT, TEST_PROMPTS, signInAdvice } from '@platform/integration';
import type { IntegrationGuide } from '@platform/integration';

/** Steps follow OpenAI's own pages. Nobody has tried them here yet. See docs/integrations/chatgpt.md. */
export const CHATGPT_GUIDE = {
  provider: 'openai_chatgpt_dots',
  name: 'ChatGPT',
  defaultAgentName: 'My ChatGPT',
  intro:
    'Connect the ChatGPT you already use to this platform, and choose exactly what it may do here.',
  callsNote: 'ChatGPT calls us, never the other way around, and only while it works for you.',
  limit: {
    title: 'This does not prove ChatGPT Dots',
    text: 'A verified connection shows that ChatGPT connected, not that a dot can use it. OpenAI does not say whether dots can use a server that you add yourself. One person reported in December 2026 that theirs could.',
  },
  requirements: [
    'These steps come from OpenAI’s pages. We have not tried them with a real ChatGPT yet.',
    'Use ChatGPT in a web browser. OpenAI says that servers cannot be added in the mobile app.',
    'OpenAI lists full support for Business, Enterprise and Edu workspaces.',
    'On Pro, OpenAI allows reading only. ChatGPT may then be unable to send messages or results.',
    'OpenAI does not list Free and Plus. If you cannot find the option, your plan probably does not have it.',
  ],
  signInHost: 'chatgpt.com',
  settings: { label: 'Open ChatGPT’s plugins', url: 'https://chatgpt.com/plugins' },
  setupSteps: [
    'In ChatGPT on the web, open Plugins, press the plus button and choose Add custom MCP server.',
    'Enter a name that you will recognise. Under Connection, paste the server address from step 2.',
    'For authentication, choose OAuth.',
    'Read the risk warning, tick the box and press Create as a plugin.',
    'Install or connect the plugin when ChatGPT asks. Your browser comes back to this platform.',
  ],
  setupHelp: {
    title: 'If ChatGPT shows something else',
    items: [
      'We have not tried these steps with a real ChatGPT yet, so the words there may differ.',
      'In a workspace, an admin may have to allow custom servers first.',
      'If it asks for a client ID, choose the option that registers automatically.',
    ],
  },
  promptHint:
    'Start a new chat, type @ and pick the plugin, then paste one of these. ChatGPT asks you before it writes anything.',
  prompts: [...TEST_PROMPTS, DELEGATION_PROMPT],
  removal: 'In ChatGPT, open Plugins, select the plugin and remove it.',
  advice: signInAdvice('ChatGPT'),
} as const satisfies IntegrationGuide;
