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
import { LANGUAGE_NAMES, isAbsent, minutesOf } from './labels';
import { Minutes } from './minutes';
import { RoundChoice } from './round-choice';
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
  const { meeting, voices, natural, offline, mic, notice } = conversation;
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
          {meeting.live || !meeting.entries.some(({ fromAgent }) => fromAgent) ? null : (
            <section
              aria-labelledby="minutes"
              className="space-y-3 rounded-2xl border border-gold/40 bg-card p-4"
            >
              <h2 id="minutes" className="font-semibold">
                Minutes
              </h2>
              <Minutes
                minutes={minutesOf(meeting)}
                minutesBy={meeting.minutesBy}
                language={meeting.language}
              />
            </section>
          )}
          <Tiles
            meeting={meeting}
            speakingAgentId={conversation.speakingAgentId}
            withoutPermission={withoutPermission}
            self={canTalk ? { camera, listening: mic.listening } : null}
          />
          {canTalk && meeting.maxRounds === 0 && meeting.participants.length > 1 ? (
            <Notice>
              The server is older than this page, so the agents cannot discuss as chosen here.
              Deploy the API and MCP services to change that.
            </Notice>
          ) : null}
          {canTalk && natural?.failed ? (
            <Notice>
              Natural voices do not work right now or are used up for this month. The browser reads
              instead. You can try them again under More.
            </Notice>
          ) : null}
          {canTalk && !natural?.on && voices.length === 0 ? (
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
        {canTalk ? <RoundChoice conversation={conversation} /> : null}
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
