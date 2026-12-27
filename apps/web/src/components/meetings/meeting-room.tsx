'use client';

import type { Meeting } from '@platform/contracts';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { endMeetingAction } from '@/app/(dashboard)/meetings/actions';
import { StatusBadge } from '@/components/ui/status-badge';
import { CallControls, type PanelName } from './call-controls';
import { ChatPanel, MorePanel } from './call-panel';
import { Caption } from './caption';
import { Invitation } from './invitation';
import { LANGUAGE_NAMES, isAbsent } from './labels';
import { Tiles } from './tiles';
import { useCamera } from './use-camera';
import { useConversation } from './use-conversation';

function RoomHeader({ meeting }: { meeting: Meeting }) {
  const present = meeting.participants.filter((participant) => !isAbsent(participant)).length;
  return (
    <div className="flex items-center gap-2">
      <Link
        href="/meetings"
        aria-label="All meetings"
        className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-5" />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 dir="auto" className="truncate text-left text-lg leading-tight font-bold lg:text-2xl">
          {meeting.topic}
        </h1>
        <p className="truncate text-sm text-hub-muted">
          {meeting.live ? `${present} of ${meeting.participants.length} agents here · ` : null}
          {LANGUAGE_NAMES[meeting.language]}
        </p>
    <button
      type="button"
      onClick={mic.listening ? finishListening : listen}
      className={cn(
        'inline-flex min-h-14 shrink-0 items-center justify-center gap-3 rounded-full px-7 text-lg font-semibold text-hub shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hub-orbit max-lg:w-full',
        mic.listening
          ? 'bg-line-open-bright ring-4 ring-line-open-bright/30'
          : 'bg-hub-foreground hover:bg-white',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn('size-5', mic.listening && 'fill-current motion-safe:animate-pulse')}
      />
      {label}
    </button>
  );
}

/**
 * What happens now, and the button to speak. It stays at the bottom of a small screen, because the
 * meeting is held there with the thumb.
 */
function TalkBar({
  conversation,
  problem,
}: {
  conversation: Conversation;
  problem: string | null;
}) {
  return (
    <section
      aria-label="Speak"
      data-talk-bar=""
      className="isolate overflow-hidden bg-hub bg-linear-to-br from-hub-from to-hub-to text-hub-foreground max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-10 max-lg:mb-0 max-lg:rounded-t-2xl max-lg:shadow-[0_-12px_28px_-12px_rgb(20_48_45/0.45)] lg:relative lg:rounded-2xl lg:shadow-raised"
    >
      <Orbits />
      <div className="relative mx-auto flex max-w-5xl flex-col gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:flex-row lg:items-center lg:justify-between lg:gap-6 lg:p-6">
        <div className="min-w-0 space-y-2">
          <p role="status" className="font-medium wrap-anywhere lg:text-lg">
            {statusText(conversation)}
          </p>
          <p
            role="alert"
            className="rounded-md bg-line-open-soft px-3 py-2 text-sm text-line-open-text empty:hidden"
          >
            {problem}
          </p>
        </div>
        <TalkButton conversation={conversation} />
      </div>
      <StatusBadge variant={meeting.live ? 'live' : 'neutral'}>
        {meeting.live ? 'Running' : 'Ended'}
      </StatusBadge>
    </div>
  );
}

function Notice({ children }: { children: string }) {
  return (
    <p className="rounded-xl bg-line-open-soft px-3 py-2 text-sm text-line-open-text">{children}</p>
  );
}

interface MeetingRoomProps {
  initial: Meeting;
  /** Agents whose access does not include meetings. */
  withoutPermission: readonly string[];
}

/** One meeting, laid out like a video call that fills the screen. */
export function MeetingRoom({ initial, withoutPermission }: MeetingRoomProps) {
  const conversation = useConversation(initial);
  const { meeting, voices, offline, mic, notice } = conversation;
  const canTalk = meeting.live && meeting.canSpeak;
  const camera = useCamera(canTalk);
  // Whoever cannot talk came to read.
  const [panel, setPanel] = useState<PanelName | null>(canTalk ? null : 'chat');
  const [endError, setEndError] = useState<string | null>(null);

  const end = async () => {
    conversation.silence();
    try {
      const { error } = await endMeetingAction({
        organizationId: meeting.organizationId,
        meetingId: meeting.id,
      });
      setEndError(error);
      await conversation.refresh();
    } catch {
      setEndError('The meeting could not be ended. Try again.');
    }
  };
  const closePanel = () => {
    setPanel(null);
  };
  const Panel = panel === 'chat' ? ChatPanel : MorePanel;

  return (
    <div
      data-call=""
      className="fixed inset-x-0 top-0 isolate flex h-dvh flex-col gap-3 bg-hub-to bg-radial-[at_50%_0%] from-hub to-hub-to to-70% p-3 text-foreground md:left-60 lg:p-5"
    >
      <RoomHeader meeting={meeting} />
      <div className="relative flex min-h-0 flex-1 gap-3">
        <div className="@container -m-1 flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-1">
          <Invitation meeting={meeting} withoutPermission={withoutPermission} />
          <Tiles
    <>
      <div className="relative isolate flex flex-wrap items-start justify-between gap-3 overflow-hidden rounded-2xl bg-hub bg-linear-to-br from-hub-from to-hub-to p-5 text-hub-foreground shadow-raised sm:p-7">
        <Orbits />
        <div className="relative min-w-0 space-y-1">
          <h1
            dir="auto"
            className="text-2xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-4xl"
          >
            {meeting.topic}
          </h1>
          <p className="text-sm text-hub-muted">{LANGUAGE_NAMES[meeting.language]}</p>
        </div>
        <StatusBadge variant={meeting.live ? 'live' : 'neutral'} className="relative">
          {meeting.live ? 'Running' : 'Ended'}
        </StatusBadge>
      </div>
      {offline ? (
        <Alert role="alert">
          <AlertTitle>The meeting cannot be reached</AlertTitle>
          <p>We keep trying. If this stays, reload the page and sign in again.</p>
        </Alert>
      ) : null}
      {meeting.live && voices.length === 0 ? (
        <Alert role="note">
          <AlertTitle>No voice for this language in this browser</AlertTitle>
          <p>Answers are only written here. Open this page in Microsoft Edge to hear them.</p>
        </Alert>
      ) : null}
      <div
        className={cn(
          'grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr]',
          // Room for the talk bar, which covers the bottom of a small screen.
          canTalk && 'max-lg:pb-52',
        )}
      >
        <div className="min-w-0 lg:col-start-2">
          <Participants
            meeting={meeting}
            speakingAgentId={conversation.speakingAgentId}
            withoutPermission={withoutPermission}
            self={canTalk ? { camera, listening: mic.listening } : null}
          />
          {canTalk && voices.length === 0 ? (
            <Notice>
              No voice for this language in this browser, so answers are only written. Open this
              page in Microsoft Edge to hear them.
            </Notice>
          ) : null}
          {canTalk && !conversation.microphoneAvailable ? (
            <Notice>
              This browser cannot turn speech into text. Type in the chat, or use Chrome or Edge.
            </Notice>
          ) : null}
        </div>
        {panel ? (
          <Panel key={panel} conversation={conversation} canTalk={canTalk} onClose={closePanel} />
        ) : null}
      </div>
      <div className="mx-auto w-full max-w-3xl space-y-3 pb-[env(safe-area-inset-bottom)]">
        <p
          role="alert"
          className="rounded-xl bg-line-open-soft px-3 py-2 text-sm text-line-open-text empty:hidden"
        >
          {offline
            ? 'The meeting cannot be reached. We keep trying. If this stays, reload the page and sign in again.'
            : (endError ?? mic.problem ?? camera.problem ?? notice)}
        </p>
        <Caption conversation={conversation} />
        <CallControls
          conversation={conversation}
          camera={canTalk ? { on: camera.status !== 'off', toggle: camera.toggle } : null}
          panel={panel}
          onPanel={setPanel}
          onEnd={end}
        />
      </div>
    </div>
  );
}
