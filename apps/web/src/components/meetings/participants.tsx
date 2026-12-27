import type { Meeting, MeetingParticipant } from '@platform/contracts';
import { Volume2 } from 'lucide-react';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { CopyBlock } from '@/components/integrations/copy-block';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';
import { JOIN_MESSAGE, STATE_LABELS, describeStay } from './labels';

interface ParticipantRowProps {
  participant: MeetingParticipant;
  speaking: boolean;
  mayJoin: boolean;
}

function ParticipantRow({ participant, speaking, mayJoin }: ParticipantRowProps) {
  const { name, provider, state, waitingTurn } = participant;
  const { label, variant } = STATE_LABELS[state];
  const stay = describeStay(participant);
  return (
    <li
      className={cn(
        'flex items-start gap-3 rounded-xl border p-3',
        speaking && 'border-line-live bg-line-live-soft ring-2 ring-line-live',
      )}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full border bg-card">
        <ProviderLogo
          provider={provider}
          className={cn('size-6', (state === 'not_joined' || state === 'gone') && 'opacity-40')}
        />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-base font-semibold wrap-anywhere">{name}</p>
          {speaking ? (
            <Badge variant="live" className="gap-2 rounded-md px-3 py-1">
              <Volume2 aria-hidden="true" className="motion-safe:animate-pulse" />
              Speaking
            </Badge>
          ) : (
            <StatusBadge variant={variant}>
              {state === 'listening' && waitingTurn === 'queued' ? 'Next' : label}
            </StatusBadge>
          )}
        </div>
        {stay ? <p className="text-sm text-muted-foreground">{stay}</p> : null}
        {!mayJoin ? (
          <p className="text-sm">
            It has no permission for meetings. Connect it again and tick “Join meetings”.
          </p>
        ) : null}
      </div>
    </li>
  );
}

interface ParticipantsProps {
  meeting: Meeting;
  /** The agent whose answer is heard at this moment. */
  speakingAgentId: string | null;
  withoutPermission: readonly string[];
}

export function Participants({ meeting, speakingAgentId, withoutPermission }: ParticipantsProps) {
  const absent = meeting.participants.filter(({ state }) => ['not_joined', 'gone'].includes(state));
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>In this meeting</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-2">
          {meeting.participants.map((participant) => (
            <ParticipantRow
              key={participant.agentId}
              participant={participant}
              speaking={participant.agentId === speakingAgentId}
              mayJoin={!withoutPermission.includes(participant.agentId)}
            />
          ))}
        </ul>
        {meeting.live && absent.length > 0 ? (
          <div className="space-y-2 text-sm">
            <p>
              We cannot call an agent in. Send this message in the app of{' '}
              <strong className="wrap-anywhere">
                {absent.map(({ name }) => name).join(' and ')}
              </strong>
              :
            </p>
            <CopyBlock label="the message for your agents" text={JOIN_MESSAGE} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
