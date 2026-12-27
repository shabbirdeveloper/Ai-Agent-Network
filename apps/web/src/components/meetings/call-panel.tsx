'use client';

import {
  DISCUSSION_ROUNDS,
  MAX_ROUNDS,
  MAX_SPOKEN_LENGTH,
  type MeetingAction,
} from '@platform/contracts';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { FollowUpTask } from './follow-up-task';
import { answersIn, describeStay, isAbsent } from './labels';
import { Transcript } from './transcript';
import type { Conversation } from './use-conversation';
import { VoiceSettings } from './voice-settings';

interface PanelProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Covers the tiles on a phone and stands beside them in a wide room. */
function Panel({ title, onClose, children }: PanelProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section
      aria-label={title}
      onKeyDown={({ key }) => {
        if (key === 'Escape') onClose();
      }}
      className="absolute inset-0 z-10 flex flex-col overflow-hidden rounded-2xl border bg-card lg:static lg:w-[24rem] lg:shrink-0"
    >
      <div className="flex items-center justify-between gap-2 border-b py-1 pr-1 pl-4">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
          {title}
        </h2>
        <button
          type="button"
          aria-label={`Close ${title}`}
          onClick={onClose}
          className="grid size-11 place-items-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {children}
    </section>
  );
}

function TypeInstead({ conversation }: { conversation: Conversation }) {
  const { say, sending } = conversation;
  const [text, setText] = useState('');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        void say(text).then((sent) => {
          if (sent) setText('');
        });
      }}
      className="space-y-1.5 border-t p-4"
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
        <Button type="submit" className="h-11" disabled={sending}>
          Send
        </Button>
      </div>
    </form>
  );
}

interface RoomPanelProps {
  conversation: Conversation;
  /** Whether the person can still take part. */
  canTalk: boolean;
  onClose: () => void;
}

/** Everything that was said, and a field to type instead of speaking. */
export function ChatPanel({ conversation, canTalk, onClose }: RoomPanelProps) {
  const { meeting, mic } = conversation;
  return (
    <Panel title="Chat" onClose={onClose}>
      <Transcript
        entries={meeting.entries}
        participants={meeting.participants}
        language={meeting.language}
        heard={mic.heard}
      />
      {canTalk ? <TypeInstead conversation={conversation} /> : null}
    </Panel>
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
        className="size-4 shrink-0 accent-hub-orbit"
      />
      {label}
    </label>
  );
}

function HowItRuns({ conversation, onClose }: Omit<RoomPanelProps, 'canTalk'>) {
  const { meeting, act, target, setTarget, rounds, setRounds, sending } = conversation;
  const present = meeting.participants.filter((participant) => !isAbsent(participant));
  const summarizer = present.find(({ agentId }) => agentId === target) ?? present[0];
  // An API that does not say how many rounds it allows takes three at most.
  const discussion = meeting.maxRounds > 0 && rounds > 1 ? rounds : DISCUSSION_ROUNDS;
  const ask = (action: MeetingAction) => {
    void act(action);
    onClose();
  };
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="target">Who should answer?</Label>
        <Select
          id="target"
          value={target ?? ''}
          onChange={(event) => {
            setTarget(event.target.value || null);
          }}
        >
          <option value="">Everyone</option>
          {meeting.participants.map(({ agentId, name }) => (
            <option key={agentId} value={agentId}>
              Only {name}
            </option>
          ))}
        </Select>
        <p className="text-sm text-muted-foreground">
          Calling an agent by name goes first: only that one answers, and the others listen.
        </p>
      </div>
      {meeting.participants.length > 1 ? (
        <div className="space-y-1.5">
          <Label htmlFor="rounds">When everyone is asked</Label>
          <Select
            id="rounds"
            value={rounds}
            disabled={meeting.maxRounds === 0}
            onChange={(event) => {
              setRounds(Number(event.target.value));
            }}
          >
            <option value={1}>One answer each, no discussion</option>
            {Array.from({ length: MAX_ROUNDS - 1 }, (_, index) => index + 2).map((count) => (
              <option key={count} value={count}>
                Discuss {count} rounds, {answersIn(meeting, count)} answers
              </option>
            ))}
          </Select>
          <p className="text-sm text-muted-foreground">
            The agents take turns by themselves. Speak at any time to cut in, or press Stop here.
            Each answer uses that agent’s own plan.
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {meeting.participants.length > 1 ? (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={sending || present.length < 2}
            onClick={() => {
              ask({ action: 'discuss', rounds: discussion });
            }}
          >
            Discuss more, {discussion} rounds
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={sending || !summarizer}
          onClick={() => {
            if (summarizer) ask({ action: 'summarize', agentId: summarizer.agentId });
          }}
        >
          Ask for a summary
        </Button>
      </div>
      <div>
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
        {conversation.natural ? (
          <Toggle
            label="Natural voices"
            checked={conversation.natural.on}
            onChange={conversation.natural.turn}
          />
        ) : null}
      </div>
    </>
  );
}

/** What is needed now and then: who answers, voices, a task, and what is known about each agent. */
export function MorePanel({ conversation, canTalk, onClose }: RoomPanelProps) {
  const { meeting, natural } = conversation;
  return (
    <Panel title="More" onClose={onClose}>
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {canTalk ? <HowItRuns conversation={conversation} onClose={onClose} /> : null}
        {canTalk ? <VoiceSettings conversation={conversation} /> : null}
        <div className="space-y-2 text-sm">
          <h3 className="font-semibold">How the agents did</h3>
          <ul className="space-y-2">
            {meeting.participants.map((participant) => (
              <li key={participant.agentId}>
                <p className="font-medium wrap-anywhere">{participant.name}</p>
                <p className="text-muted-foreground">
                  {describeStay(participant) ?? 'Has not joined'}
                </p>
              </li>
            ))}
          </ul>
        </div>
        <FollowUpTask meeting={meeting} />
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            Only you see your camera. It is not recorded, saved or sent anywhere, and your agents
            cannot see it.
          </p>
          <p>
            Your browser may send your voice to its maker, such as Google or Microsoft, to turn it
            into text. We receive and keep only the text. A running meeting uses your agents’ own
            plans.
          </p>
          {natural ? (
            <p>
              Natural voices are computer voices from Google, not the agents’ own. Google receives
              what the agents say in order to read it aloud.
            </p>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}
