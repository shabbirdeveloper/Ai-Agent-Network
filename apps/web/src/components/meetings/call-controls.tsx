'use client';

import {
  MessageCircle,
  Mic,
  PhoneOff,
  SendHorizontal,
  SlidersHorizontal,
  Video,
  VideoOff,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Conversation } from './use-conversation';

export type PanelName = 'chat' | 'more';

interface RoundButtonProps extends ComponentProps<'button'> {
  icon: LucideIcon;
  /** The short word below the button. The full name for screen readers contains it. */
  caption: string;
  name: string;
  tone?: 'plain' | 'active' | 'main' | 'danger';
}

const TONES = {
  plain: 'bg-muted text-foreground group-hover:bg-accent',
  active: 'bg-hub-orbit text-hub-to',
  main: 'bg-gold text-hub-to group-hover:brightness-110',
  danger: 'bg-[#c22f22] text-white group-hover:bg-[#d63b2d]',
} as const;

function RoundButton({ icon: Icon, caption, name, tone = 'plain', ...props }: RoundButtonProps) {
  return (
    <button
      type="button"
      aria-label={name}
      className="group flex min-w-14 flex-col items-center gap-1 rounded-xl text-xs text-hub-muted focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:opacity-50"
      {...props}
    >
      <span
        className={cn(
          'grid size-13 place-items-center rounded-full transition-[background-color,filter]',
          TONES[tone],
        )}
      >
        <Icon aria-hidden="true" className="size-6" />
      </span>
      {caption}
    </button>
  );
}

interface CallControlsProps {
  conversation: Conversation;
  /** Null when the person only looks on, or the meeting has ended. */
  camera: { on: boolean; toggle: () => void } | null;
  panel: PanelName | null;
  onPanel: (panel: PanelName | null) => void;
  onEnd: () => Promise<void>;
}

/** The round buttons at the bottom of the room. */
export function CallControls({ conversation, camera, panel, onPanel, onEnd }: CallControlsProps) {
  const { mic, speakingAgentId, microphoneAvailable, listen, finishListening } = conversation;
  const [step, setStep] = useState<'none' | 'asking' | 'ending'>('none');
  if (camera && step !== 'none') {
    const ending = step === 'ending';
    return (
      <div
        role="group"
        aria-label="End the meeting?"
        className="flex min-h-[4.5rem] flex-wrap items-center justify-center gap-3"
      >
        <div className="text-center">
          <p className="font-medium">End the meeting for everyone?</p>
          <p className="text-sm text-hub-muted">An agent that is still here writes the minutes.</p>
        </div>
        <div className="flex gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-11"
            autoFocus
            disabled={ending}
            onClick={() => {
              setStep('none');
            }}
          >
            Stay
          </Button>
          <Button
            type="button"
            className="h-11 bg-[#c22f22] text-white hover:bg-[#d63b2d]"
            disabled={ending}
            onClick={() => {
              setStep('ending');
              void onEnd().finally(() => {
                setStep('none');
              });
            }}
          >
            {ending ? 'Ending…' : 'End meeting'}
          </Button>
        </div>
      </div>
    );
  }
  const panelButton = (name: PanelName) => ({
    'aria-expanded': panel === name,
    tone: panel === name ? ('active' as const) : ('plain' as const),
    onClick: () => {
      onPanel(panel === name ? null : name);
    },
  });
  return (
    <div role="group" aria-label="Meeting controls" className="flex justify-center gap-2 sm:gap-5">
      {camera && microphoneAvailable ? (
        <RoundButton
          icon={mic.listening ? SendHorizontal : Mic}
          caption={mic.listening ? 'Send' : 'Speak'}
          name={mic.listening ? 'Done, send' : speakingAgentId ? 'Interrupt and speak' : 'Speak'}
          tone={mic.listening ? 'active' : 'main'}
          onClick={mic.listening ? finishListening : listen}
        />
      ) : null}
      {camera ? (
        <RoundButton
          icon={camera.on ? Video : VideoOff}
          caption="Camera"
          name={camera.on ? 'Turn camera off' : 'Turn camera on'}
          tone={camera.on ? 'active' : 'plain'}
          onClick={camera.toggle}
        />
      ) : null}
      <RoundButton icon={MessageCircle} caption="Chat" name="Chat" {...panelButton('chat')} />
      <RoundButton icon={SlidersHorizontal} caption="More" name="More" {...panelButton('more')} />
      {camera ? (
        <RoundButton
          icon={PhoneOff}
          caption="End"
          name="End"
          tone="danger"
          onClick={() => {
            setStep('asking');
          }}
        />
      ) : null}
    </div>
  );
}
