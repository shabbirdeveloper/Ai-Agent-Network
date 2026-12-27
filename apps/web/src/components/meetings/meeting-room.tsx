'use client';

import { MAX_SPOKEN_LENGTH, type Meeting } from '@platform/contracts';
import { Mic, Square } from 'lucide-react';
import { useState } from 'react';
import { endMeetingAction } from '@/app/(dashboard)/meetings/actions';
import { Orbits } from '@/components/layout/orbits';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';
import { FollowUpTask } from './follow-up-task';
import { LANGUAGE_NAMES } from './labels';
import { Participants } from './participants';
import { Transcript } from './transcript';
import { useConversation } from './use-conversation';
import { VoiceSettings } from './voice-settings';

type Conversation = ReturnType<typeof useConversation>;

const nameOf = (meeting: Meeting, agentId: string | null) =>
  meeting.participants.find((participant) => participant.agentId === agentId)?.name ?? 'An agent';

function statusText({ meeting, mic, speakingAgentId, busy, sending }: Conversation): string {
  if (mic.listening) return 'Listening. Pause when you are done, or press the button to send.';
  if (speakingAgentId) return `${nameOf(meeting, speakingAgentId)} is speaking.`;
  if (sending) return 'Sending…';
  if (busy) {
    const next = meeting.participants.find(({ waitingTurn }) => waitingTurn === 'open');
    return `Waiting for ${next?.name ?? 'an answer'}…`;
  }
  return 'Press the button and speak.';
}

function TalkButton({ conversation }: { conversation: Conversation }) {
  const { mic, speakingAgentId, microphoneAvailable, listen, finishListening } = conversation;
  if (!microphoneAvailable) {
    return (
      <p className="text-sm text-hub-muted">
        This browser cannot turn speech into text. Type below, or use Chrome or Edge.
      </p>
    );
  }
  const label = mic.listening ? 'Done, send' : speakingAgentId ? 'Interrupt and speak' : 'Speak';
  const Icon = mic.listening ? Square : Mic;
  return (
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
      <Orbits wide />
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
    </section>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={({ target }) => {
          onChange(target.checked);
        }}
        className="size-4 shrink-0 accent-primary"
      />
      {label}
    </label>
  );
}

function TypeInstead({ conversation }: { conversation: Conversation }) {
  const { act, target, sending } = conversation;
  const [text, setText] = useState('');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        void act({ action: 'say', text, agentId: target }).then((sent) => {
          if (sent) setText('');
        });
      }}
      className="space-y-1.5"
    >
      <Label htmlFor="say">Or type</Label>
      <div className="flex gap-2">
        <Input
          id="say"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
          maxLength={MAX_SPOKEN_LENGTH}
          autoComplete="off"
          dir="auto"
        />
        <Button type="submit" variant="outline" className="h-11" disabled={sending}>
          Send
        </Button>
      </div>
    </form>
  );
}

function Controls({ conversation }: { conversation: Conversation }) {
  const { meeting, act, target, setTarget, sending, mic, notice, silence, refresh } = conversation;
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const present = meeting.participants.filter(
    ({ state }) => state !== 'not_joined' && state !== 'gone',
  );
  const summarizer = present.find(({ agentId }) => agentId === target) ?? present[0];
  const end = async () => {
    silence();
    setEnding(true);
    try {
      setEndError(
        (
          await endMeetingAction({
            organizationId: meeting.organizationId,
            meetingId: meeting.id,
          })
        ).error,
      );
      await refresh();
    } catch {
      setEndError('The meeting could not be ended. Try again.');
    } finally {
      setEnding(false);
    }
  };
  return (
    <div className="space-y-4">
      <TalkBar conversation={conversation} problem={endError ?? mic.problem ?? notice} />
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap gap-x-6">
          {conversation.microphoneAvailable ? (
            <Toggle
              label="Open the microphone again after each answer"
              checked={conversation.handsFree}
              onChange={conversation.setHandsFree}
            />
          ) : null}
          <Toggle
            label="Read answers aloud"
            checked={conversation.readAloud}
            onChange={conversation.setReadAloud}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="target">Who should answer?</Label>
          <Select
            id="target"
            value={target ?? ''}
            onChange={(event) => {
              setTarget(event.target.value || null);
            }}
          >
            <option value="">Everyone, one after the other</option>
            {meeting.participants.map(({ agentId, name }) => (
              <option key={agentId} value={agentId}>
                Only {name}
              </option>
            ))}
          </Select>
        </div>
        <TypeInstead conversation={conversation} />
        <div className="flex flex-wrap gap-2">
          {meeting.participants.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              disabled={sending || present.length < 2}
              onClick={() => {
                void act({ action: 'discuss', rounds: 2 });
              }}
            >
              Let them discuss, 2 rounds
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={sending || !summarizer}
            onClick={() => {
              if (summarizer) void act({ action: 'summarize', agentId: summarizer.agentId });
            }}
          >
            Ask for a summary
          </Button>
          <Button
            type="button"
            variant="outline"
            className="text-destructive"
            disabled={ending}
            onClick={() => {
              void end();
            }}
          >
            {ending ? 'Ending…' : 'End meeting'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

interface MeetingRoomProps {
  initial: Meeting;
  /** Agents whose access does not include meetings. */
  withoutPermission: readonly string[];
}

/** One meeting: who is there, what is said, and the person's microphone. */
export function MeetingRoom({ initial, withoutPermission }: MeetingRoomProps) {
  const conversation = useConversation(initial);
  const { meeting, voices, offline } = conversation;
  const canTalk = meeting.live && meeting.canSpeak;
  return (
    <>
      <div className="relative isolate flex flex-wrap items-start justify-between gap-3 overflow-hidden rounded-2xl bg-hub bg-linear-to-br from-hub-from to-hub-to p-5 text-hub-foreground shadow-raised sm:p-7">
        <Orbits wide />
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
          />
        </div>
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Transcript
            entries={meeting.entries}
            participants={meeting.participants}
            language={meeting.language}
            heard={conversation.mic.heard}
          />
          {canTalk ? <Controls conversation={conversation} /> : null}
          {!meeting.live ? (
            <p className="text-sm text-muted-foreground">
              This meeting has ended. A meeting also ends by itself after 20 minutes without you,
              and after 3 hours.
            </p>
          ) : null}
        </div>
        <div className="min-w-0 space-y-4 lg:col-start-2">
          {meeting.live && voices.length > 0 ? (
            <VoiceSettings
              participants={meeting.participants}
              voices={voices}
              voiceOf={conversation.voiceOf}
              onChange={conversation.chooseVoice}
            />
          ) : null}
          <FollowUpTask meeting={meeting} />
          <p className="text-sm text-muted-foreground">
            Your browser may send your voice to its maker, such as Google or Microsoft, to turn it
            into text. We receive and keep only the text. A running meeting uses your agents’ own
            plans.
          </p>
        </div>
      </div>
    </>
  );
}
