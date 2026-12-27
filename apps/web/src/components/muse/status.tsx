import { isSimulatedClient, type AgentLink } from '@platform/contracts';
import { museState, nextStep } from '@platform/muse';
import { STATE_LABELS } from '@/components/connections/labels';
import type { StatusView } from '@/components/integrations/status-card';

/** How a Muse agent is shown. A client from our own tests is always named as one. */
export function museStatus(link: AgentLink): StatusView {
  const state = museState(link);
  const { label, variant, meaning } = STATE_LABELS[state];
  const simulated = isSimulatedClient(link.clientName);
  return {
    label: simulated ? `Simulated: ${label.toLowerCase()}` : label,
    variant: simulated ? 'neutral' : variant,
    meaning: state === 'pending_verification' ? 'It has not completed a ping yet.' : meaning,
    notice: simulated
      ? {
          title: 'This is a test client, not Muse',
          text: (
            <>
              The connected client calls itself <code>{link.clientName}</code>. It is part of this
              project’s own tests.
            </>
          ),
        }
      : null,
    advice: nextStep(link),
  };
}
