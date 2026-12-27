import type { AgentConnection, AgentLink } from '@platform/contracts';
import {
  connectionProof,
  guidedState,
  nextStep,
  type IntegrationGuide,
} from '@platform/integration';
import { STATE_LABELS } from '@/components/connections/labels';
import type { StatusView } from './status-card';

/** How an agent is shown. Only a sign-in by the provider itself is shown as live. */
export function guidedStatus(
  { name, advice }: Pick<IntegrationGuide, 'name' | 'advice'>,
  link: AgentLink,
  connection: AgentConnection | undefined,
): StatusView {
  const state = guidedState(link);
  const { label, variant, meaning } = STATE_LABELS[state];
  const client = link.clientName ?? connection?.clientName ?? 'An app';
  switch (connectionProof(link, connection)) {
    case 'simulated':
      return {
        label: `Simulated: ${label.toLowerCase()}`,
        variant: 'neutral',
        meaning,
        notice: {
          title: `This is a test client, not ${name}`,
          text: `The connected client calls itself ${client}. It is part of this project’s own tests.`,
        },
        advice: null,
      };
    case 'other_app':
      return {
        label: 'Other app signed in',
        variant: 'neutral',
        meaning: `${name} itself is not connected.`,
        notice: {
          title: `This could not be tied to ${name}`,
          text: `${client} signed in as this agent, but not through a known ${name} address. If you do not know it, disconnect it below.`,
        },
        advice: null,
      };
    case 'token':
      return {
        label: 'Verified by token',
        variant: 'neutral',
        meaning: 'A client with this agent’s access token completed a ping.',
        notice: {
          title: `This does not prove that it is ${name}`,
          text: `Anyone who has the token can use it. Connect ${name} with sign-in to confirm it.`,
        },
        advice: null,
      };
    default:
      return {
        label,
        variant,
        meaning: state === 'pending_verification' ? 'It has not completed a ping yet.' : meaning,
        notice: null,
        advice: nextStep(link, name, advice),
      };
  }
}
