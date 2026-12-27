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
  /** What stays open once the provider has connected here, when that answers `openQuestion`. */
  readonly openQuestionOnceConnected?: string;
  readonly documentationUrl: string;
  /**
   * Addresses on the vendor's own hosts that take people back after sign-in. Only the vendor can
   * receive a code sent there. An entry that ends in "/" matches everything below it. The evidence
   * for each address is in docs/provider-compatibility.md.
   */
  readonly signInCallbacks: readonly string[];
}

export const PROVIDER_CATALOG: Readonly<Record<AgentProvider, ProviderDefinition>> = {
  meta_muse: {
    id: 'meta_muse',
    name: 'Muse AI',
    vendor: 'Meta',
    documentedSupport:
      'Muse can create custom connectors when you ask it to. Meta does not name MCP on that page.',
    openQuestion:
      'Whether your own Muse can connect here. Others report that theirs reached MCP servers.',
    openQuestionOnceConnected:
      'How reliably tasks you schedule in Muse use this connection. One run appears to have done so.',
    documentationUrl: 'https://www.meta.com/help/superintelligence/1687253048996149/',
    // Not documented by Meta, but seen in several independent reports, on two hosts that Meta runs.
    signInCallbacks: [
      'https://agent.meta.ai/api/hatch/oauth/callback',
      'https://muse.ai/api/hatch/oauth/callback',
    ],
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

/** What is still unproven about a provider, given whether it has connected here. */
export const openQuestionFor = (provider: ProviderDefinition, connected: boolean): string =>
  (connected ? provider.openQuestionOnceConnected : undefined) ?? provider.openQuestion;

/** Whether a sign-in goes to an address that belongs to the provider. */
export function isProviderCallback(provider: AgentProvider, redirectUri: string): boolean {
  return PROVIDER_CATALOG[provider].signInCallbacks.some((callback) =>
    callback.endsWith('/') ? redirectUri.startsWith(callback) : redirectUri === callback,
  );
}
