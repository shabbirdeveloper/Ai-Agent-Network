import type { AgentProvider } from '@platform/contracts';
import type { FailureAdvice } from './progress.js';
import type { TestPrompt } from './prompts.js';

/**
 * What the dashboard needs to guide a person through connecting one provider with OAuth sign-in.
 * It holds texts and facts only. Sources are in docs/integrations.
 */
export interface IntegrationGuide {
  readonly provider: AgentProvider;
  /** The app that signs in and calls. It can be wider than the product named in the catalog. */
  readonly name: string;
  readonly defaultAgentName: string;
  readonly intro: string;
  /** When the provider calls us. */
  readonly callsNote: string;
  /** What a verified connection does not prove. */
  readonly limit: { readonly title: string; readonly text: string };
  /** What to know before starting, such as plans. */
  readonly requirements: readonly string[];
  /** Hosts to expect on the approval page. */
  readonly signInHost: string;
  readonly settings: { readonly label: string; readonly url: string };
  readonly setupSteps: readonly string[];
  /** What to do when the provider's own screen looks different. */
  readonly setupHelp: { readonly title: string; readonly items: readonly string[] };
  readonly promptHint: string;
  readonly prompts: readonly TestPrompt[];
  /** How to remove the connector on the provider's side. */
  readonly removal: string;
  readonly advice: FailureAdvice;
}
