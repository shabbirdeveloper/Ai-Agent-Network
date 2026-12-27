import type { Meeting } from '@platform/contracts';
import { CopyBlock } from '@/components/integrations/copy-block';
import { JOIN_MESSAGE, isAbsent } from './labels';

const list = new Intl.ListFormat('en', { type: 'conjunction' });

interface InvitationProps {
  meeting: Meeting;
  withoutPermission: readonly string[];
}

/** What the person does to bring in the agents that are missing. */
export function Invitation({ meeting, withoutPermission }: InvitationProps) {
  const absent = meeting.participants.filter(isAbsent);
  if (!meeting.live || absent.length === 0) return null;
  const names = (blocked: boolean) =>
    absent
      .filter(({ agentId }) => withoutPermission.includes(agentId) === blocked)
      .map(({ name }) => name);
  const missing = names(false);
  const blocked = names(true);
  return (
    <div className="space-y-2 rounded-2xl border border-gold/40 bg-card px-4 py-1 text-sm">
      {blocked.length > 0 ? (
        <p className="py-2 wrap-anywhere">
          {list.format(blocked)} {blocked.length === 1 ? 'has' : 'have'} no permission for meetings.
          Connect again and tick “Join meetings”.
        </p>
      ) : null}
      {missing.length > 0 ? (
        // Open until the first agent is in, because nothing works before that.
        <details open={absent.length === meeting.participants.length}>
          <summary className="min-h-11 cursor-pointer py-3 font-medium wrap-anywhere">
            Bring in {list.format(missing)}
          </summary>
          <div className="space-y-2 pb-3">
            <p>We cannot call an agent. Send this message in its own app:</p>
            <CopyBlock label="the message for your agents" text={JOIN_MESSAGE} />
          </div>
        </details>
      ) : null}
    </div>
  );
}
