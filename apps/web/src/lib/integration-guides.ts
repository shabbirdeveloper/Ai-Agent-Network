import type { AgentProvider } from '@platform/contracts';
import { CHATGPT_GUIDE } from '@platform/chatgpt';
import { CLAUDE_GUIDE } from '@platform/claude';
import type { IntegrationGuide } from '@platform/integration';

/** The page of each provider. */
export const INTEGRATION_PATHS: Readonly<Record<AgentProvider, string>> = {
  meta_muse: '/integrations/muse',
  anthropic_claude_duet: '/integrations/claude',
  openai_chatgpt_dots: '/integrations/chatgpt',
};

/** Providers that share one page layout. Muse has its own, because it can also use a token. */
const GUIDES: readonly IntegrationGuide[] = [CLAUDE_GUIDE, CHATGPT_GUIDE];

export const findGuide = (name: string): IntegrationGuide | undefined =>
  GUIDES.find(({ provider }) => INTEGRATION_PATHS[provider] === `/integrations/${name}`);
