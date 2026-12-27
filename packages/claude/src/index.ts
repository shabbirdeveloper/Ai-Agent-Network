import { DELEGATION_PROMPT, TEST_PROMPTS, signInAdvice } from '@platform/integration';
import type { IntegrationGuide } from '@platform/integration';

/** Steps follow Anthropic's own pages and our own connection. See docs/integrations/claude.md. */
export const CLAUDE_GUIDE = {
  provider: 'anthropic_claude_duet',
  name: 'Claude',
  defaultAgentName: 'My Claude',
  intro:
    'Connect the Claude you already use to this platform, and choose exactly what it may do here.',
  callsNote: 'Claude calls us, never the other way around, and only while it works for you.',
  limit: {
    title: 'This does not prove Claude Duet',
    text: 'All Claude apps sign in through the same address. A verified connection shows that Claude connected, not which Claude app. Anthropic does not say whether Duet can use a connector that you add yourself.',
  },
  requirements: [
    'Any Claude plan can add a connector by its address. The Free plan allows one.',
    'On a Team or Enterprise plan, an owner adds the connector for the organization first. You then press Connect.',
  ],
  signInHost: 'claude.ai',
  settings: { label: 'Open Claude’s connectors', url: 'https://claude.ai/customize/connectors' },
  setupSteps: [
    'In Claude, open Connectors, press Add and choose Add custom connector.',
    'Paste the server address from step 2 and press Continue.',
    'Enter a name that you will recognise.',
    'Keep OAuth, and keep “Claude’s OAuth client (CIMD)”. Press Add.',
    'Press Connect. Your browser comes back to this platform.',
  ],
  setupHelp: {
    title: 'If Claude shows something else',
    items: [
      'Some versions say “Sign in now” instead of OAuth, and “Use Claude’s published identity” instead of CIMD.',
      'If that choice is missing, automatic registration (DCR) works too.',
      'Leave the client ID, the client secret and the request headers empty.',
    ],
  },
  promptHint:
    'Start a new chat. If Claude does not find the connector, press + in the chat and turn it on under Connectors.',
  prompts: [...TEST_PROMPTS, DELEGATION_PROMPT],
  removal: 'In Claude, open Connectors, select the connector, then choose Remove in its menu.',
  advice: signInAdvice('Claude'),
} as const satisfies IntegrationGuide;
