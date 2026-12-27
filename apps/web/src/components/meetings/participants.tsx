import type { Meeting, MeetingParticipant } from '@platform/contracts';
import { Volume2 } from 'lucide-react';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { CopyBlock } from '@/components/integrations/copy-block';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';
import { JOIN_MESSAGE, STATE_LABELS, describeStay } from './labels';
import { SelfTile } from './self-tile';
import { Tile } from './tile';

interface AgentTileProps {
  participant: MeetingParticipant;
  speaking: boolean;
  mayJoin: boolean;
}

function AgentTile({ participant, speaking, mayJoin }: AgentTileProps) {
  const { name, provider, state, waitingTurn } = participant;
  const { label, variant } = STATE_LABELS[state];
  const stay = describeStay(participant);
  const absent = state === 'not_joined' || state === 'gone';
  return (
    <Tile
      name={name}
      speaking={speaking}
      badge={
        speaking ? (
          <Badge variant="live" className="gap-2 rounded-md px-3 py-1">
            <Volume2 aria-hidden="true" className="motion-safe:animate-pulse" />
            Speaking
          </Badge>
        ) : (
          <StatusBadge variant={variant}>
            {state === 'listening' && waitingTurn === 'queued' ? 'Next' : label}
          </StatusBadge>
        )
      }
      footer={
        <>
          {stay ? <p className="px-1 text-sm text-muted-foreground">{stay}</p> : null}
          {!mayJoin ? (
            <p className="px-1 text-sm">
              It has no permission for meetings. Connect it again and tick “Join meetings”.
            </p>
          ) : null}
        </>
      }
    >
      <span
        className={cn(
          'grid size-16 place-items-center rounded-full bg-white shadow-lg @min-[16rem]:size-20',
          absent && 'opacity-50',
        )}
      >
        <ProviderLogo provider={provider} className="size-9 @min-[16rem]:size-11" />
      </span>
    </Tile>
  );
}

interface ParticipantsProps {
  meeting: Meeting;
  /** The agent whose answer is heard at this moment. */
  speakingAgentId: string | null;
  withoutPermission: readonly string[];
  /** Whether the person takes part, and whether their microphone is open. */
  self: { listening: boolean } | null;
}

/** Everyone in the meeting, each in a tile. The tile of whoever speaks lights up. */
export function Participants({
  meeting,
  speakingAgentId,
  withoutPermission,
  self,
}: ParticipantsProps) {
  const absent = meeting.participants.filter(({ state }) => ['not_joined', 'gone'].includes(state));
  // An odd tile would leave a hole on a phone, so the person's own gets the whole row there.
  const alone = (meeting.participants.length + 1) % 2 === 1;
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>In this meeting</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
          {self ? (
            <SelfTile
              listening={self.listening}
              {...(alone ? { className: 'max-lg:col-span-2' } : {})}
            />
          ) : null}
          {meeting.participants.map((participant) => (
            <AgentTile
              key={participant.agentId}
              participant={participant}
              speaking={participant.agentId === speakingAgentId}
              mayJoin={!withoutPermission.includes(participant.agentId)}
            />
          ))}
        </ul>
        {self ? (
          <p className="text-sm text-muted-foreground">
            Only you see your camera. It is not recorded, saved or sent anywhere, and your agents
            cannot see it.
          </p>
        ) : null}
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
