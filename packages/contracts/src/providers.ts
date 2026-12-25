import { z } from 'zod';

export const AGENT_PROVIDERS = [
  'meta_muse',
  'anthropic_claude_duet',
  'openai_chatgpt_dots',
] as const;

export const agentProviderSchema = z.enum(AGENT_PROVIDERS);
export type AgentProvider = z.infer<typeof agentProviderSchema>;

export interface ProviderDefinition {
  readonly id: AgentProvider;
  readonly name: string;
  readonly vendor: string;
  /** What the vendor documents today. Evidence and dates live in docs/provider-capabilities.md. */
  readonly documentedSupport: string;
  /** What must be proven before this provider can be integrated. */
  readonly openQuestion: string;
  readonly documentationUrl: string;
  /**
   * Addresses the vendor documents for returning people after sign-in. An entry that ends in "/"
   * matches everything below it. Empty means that the vendor has not published any.
   */
  readonly signInCallbacks: readonly string[];
}

export const PROVIDER_CATALOG: Readonly<Record<AgentProvider, ProviderDefinition>> = {
  meta_muse: {
    id: 'meta_muse',
    name: 'Muse AI',
    vendor: 'Meta',
    documentedSupport: 'Meta’s connector terms list MCP servers as a supported kind of connector.',
    openQuestion: 'Which address Muse signs in from, so that it can be recognised here.',
    documentationUrl: 'https://platform.muse.ai/',
    signInCallbacks: [],
  },
  anthropic_claude_duet: {
    id: 'anthropic_claude_duet',
    name: 'Claude Duet',
    vendor: 'Anthropic',
    documentedSupport: 'Claude accepts custom MCP servers, and Duet uses your Claude connectors.',
    openQuestion: 'Whether custom connectors, not just listed ones, work inside Duet.',
    documentationUrl:
      'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',
    signInCallbacks: ['https://claude.ai/api/mcp/auth_callback'],
  },
  openai_chatgpt_dots: {
    id: 'openai_chatgpt_dots',
    name: 'ChatGPT Dots',
    vendor: 'OpenAI',
    documentedSupport: 'ChatGPT accepts custom MCP servers, and dots can use connected plugins.',
    openQuestion: 'Whether a dot can use a custom MCP server, and on which plans.',
    documentationUrl:
      'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt',
    signInCallbacks: [
      'https://chatgpt.com/connector_platform_oauth_redirect',
      'https://chatgpt.com/connector/oauth/',
    ],
  },
};

/** Whether a sign-in goes to an address that the provider documents as its own. */
export function isProviderCallback(provider: AgentProvider, redirectUri: string): boolean {
  return PROVIDER_CATALOG[provider].signInCallbacks.some((callback) =>
    callback.endsWith('/') ? redirectUri.startsWith(callback) : redirectUri === callback,
  );
}
