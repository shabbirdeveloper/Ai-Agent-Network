'use client';

import { Mic, UserRound, Video, VideoOff } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Badge } from '@/components/ui/badge';
import { CAMERA_OFF, Camera } from '@/lib/camera';
import { Tile } from './tile';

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
      className="absolute inset-0 size-full -scale-x-100 object-cover"
    />
  );
}

/** The person's place in the meeting. The camera starts off and is released when they leave. */
export function SelfTile({ listening, className }: { listening: boolean; className?: string }) {
  const [camera] = useState(() => new Camera());
  const { status, stream, paused, problem } = useSyncExternalStore(
    camera.subscribe,
    camera.state,
    () => CAMERA_OFF,
  );
  useEffect(
    () => () => {
      camera.stop();
    },
    [camera],
  );
  const on = status !== 'off';
  const Icon = on ? VideoOff : Video;
  return (
    <Tile
      name="You"
      speaking={listening}
      picture={stream !== null && !paused}
      {...(className ? { className } : {})}
      badge={
        listening ? (
          <Badge variant="live" className="gap-2 rounded-md px-3 py-1">
            <Mic aria-hidden="true" className="motion-safe:animate-pulse" />
            Microphone on
          </Badge>
        ) : null
      }
      action={
        <button
          type="button"
          onClick={() => {
            if (on) camera.stop();
            else void camera.start();
          }}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-hub-foreground px-3.5 text-sm font-semibold text-hub shadow-lg transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hub-orbit"
        >
          <Icon aria-hidden="true" className="size-4" />
          {/* Only the icon where the tile is narrow, as on a phone. */}
          <span className="sr-only @min-[16rem]:not-sr-only">
            {on ? 'Turn camera off' : 'Turn camera on'}
          </span>
        </button>
      }
      footer={
        <p
          role="alert"
          className="rounded-md bg-line-open-soft px-3 py-2 text-sm text-line-open-text empty:hidden"
        >
          {problem}
        </p>
      }
    >
      {stream && !paused ? (
        <OwnPicture stream={stream} />
      ) : (
        <div className="flex flex-col items-center gap-2 pb-8 text-sm text-hub-muted">
          <UserRound aria-hidden="true" className="size-12" />
          {status === 'off' ? 'Camera off' : null}
          {status === 'starting' ? 'Starting the camera…' : null}
          {paused ? 'Your device has paused the camera.' : null}
        </div>
      )}
    </Tile>
  );
}
