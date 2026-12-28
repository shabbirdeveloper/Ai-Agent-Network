import type { Meeting, MeetingParticipant } from '@platform/contracts';
import { UserRound } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import type { CameraState } from '@/lib/camera';
import { cn } from '@/lib/utils';
import { Character } from './character';
import { STATE_LABELS, isAbsent } from './labels';

interface TileProps {
  /** Whose words are heard now. The tile lights up. */
  speaking: boolean;
  children: ReactNode;
  className?: string;
}

function Tile({ speaking, children, className }: TileProps) {
  return (
    <li
      data-speaking={speaking}
      className={cn(
        'relative isolate flex min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border bg-card p-3 text-center transition-[border-color,box-shadow]',
        speaking &&
          'border-hub-orbit shadow-[0_0_32px_-6px_var(--hub-orbit)] ring-1 ring-hub-orbit',
        className,
      )}
    >
      {children}
    </li>
  );
}

/** The person's own camera picture, mirrored as people know it from video calls. */
function OwnPicture({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  return (
    <video
      ref={video}
      autoPlay
      muted
      playsInline
      aria-label="Your camera"
      className="absolute inset-0 -z-10 size-full -scale-x-100 object-cover lg:object-contain"
    />
  );
}

function SelfTile({ camera, listening }: { camera: CameraState; listening: boolean }) {
  const { status, stream, paused } = camera;
  const picture = stream !== null && !paused;
  return (
    <Tile speaking={listening} className={cn('col-span-full', picture && 'justify-end p-0')}>
      {picture ? (
        <OwnPicture stream={stream} />
      ) : (
        <UserRound aria-hidden="true" strokeWidth={1.5} className="size-11 text-gold" />
      )}
      <div className={cn(picture && 'w-full bg-linear-to-t from-black/75 to-transparent p-2 pt-8')}>
        <p className="font-semibold">You</p>
        <p className={cn('text-sm', listening ? 'text-hub-orbit' : 'text-hub-muted')}>
          {listening ? 'Microphone on' : null}
          {!listening && status === 'starting' ? 'Starting the camera…' : null}
          {!listening && paused ? 'Your device has paused the camera.' : null}
          {!listening && status === 'off' ? 'Camera off' : null}
          {!listening && picture ? 'Only you see this picture' : null}
        </p>
      </div>
    </Tile>
  );
}

interface AgentTileProps {
  participant: MeetingParticipant;
  speaking: boolean;
  mayJoin: boolean;
  /** Fills its row where two agents stand side by side, so that no hole is left. */
  alone: boolean;
}

function AgentTile({ participant, speaking, mayJoin, alone }: AgentTileProps) {
  const { name, provider, state, waitingTurn } = participant;
  const absent = isAbsent(participant);
  const { label, variant } = STATE_LABELS[state];
  const shown =
    absent && !mayJoin
      ? 'Cannot join yet'
      : state === 'listening' && waitingTurn === 'queued'
        ? 'Next'
        : label;
  return (
    <Tile
      speaking={speaking}
      // Side by side in a row of its own, so that everybody fits on a phone.
      className={cn(alone && '@max-3xl:col-span-full @max-3xl:flex-row @max-3xl:gap-4')}
    >
      <Character
        provider={provider}
        className={cn(
          'h-20 w-24 shrink-0 @3xl:h-36 @3xl:w-44',
          // The headsets are black, so they need some light behind them on the dark tile.
          'rounded-full bg-radial from-hub-orbit/35 to-transparent to-70%',
          absent && 'opacity-50',
        )}
      />
      <div className={cn('max-w-full min-w-0', alone && '@max-3xl:text-start')}>
        <p className="line-clamp-2 font-semibold wrap-anywhere @3xl:text-lg">{name}</p>
        <p
          className={cn(
            'text-sm',
            speaking ? 'text-hub-orbit' : variant === 'open' ? 'text-gold' : 'text-hub-muted',
          )}
        >
          {speaking ? 'Speaking…' : shown}
        </p>
      </div>
    </Tile>
  );
}

interface TilesProps {
  meeting: Meeting;
  /** The agent whose answer is heard at this moment. */
  speakingAgentId: string | null;
  withoutPermission: readonly string[];
  /** Null when the person only looks on. */
  self: { camera: CameraState; listening: boolean } | null;
}

/** Everyone in the meeting: the person on top, the agents below. The one who speaks lights up. */
export function Tiles({ meeting, speakingAgentId, withoutPermission, self }: TilesProps) {
  const { participants } = meeting;
  return (
    <ul
      aria-label="In this meeting"
      className={cn(
        'grid flex-1 auto-rows-[minmax(7rem,auto)] grid-cols-2 gap-3',
        // A wide room puts three or more agents side by side, except four, which make a square.
        participants.length > 2 && participants.length !== 4 && '@3xl:grid-cols-3',
      )}
    >
      {self ? <SelfTile {...self} /> : null}
      {participants.map((participant, index) => (
        <AgentTile
          key={participant.agentId}
          participant={participant}
          speaking={participant.agentId === speakingAgentId}
          alone={participants.length % 2 === 1 && index === participants.length - 1}
          mayJoin={!withoutPermission.includes(participant.agentId)}
        />
      ))}
    </ul>
  );
}
