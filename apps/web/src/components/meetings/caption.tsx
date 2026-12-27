import { Button } from '@/components/ui/button';
import type { Conversation } from './use-conversation';
import { answersIn, isAbsent } from './labels';

interface Words {
  /** Whose words these are, or null when they are ours. */
  speaker: string | null;
  text: string;
}

function captionOf(conversation: Conversation): Words {
  const { meeting, mic, speakingAgentId, spokenWords, busy, sending, target, recipientOf, rounds } =
    conversation;
  const { participants, entries } = meeting;
  const nameOf = (agentId: string) =>
    participants.find((participant) => participant.agentId === agentId)?.name ?? 'An agent';
  const hint = (text: string): Words => ({ speaker: null, text });

  if (mic.listening) {
    const { agentId, called } = recipientOf(mic.heard);
    return mic.heard
      ? { speaker: called && agentId ? `You, only to ${nameOf(agentId)}` : 'You', text: mic.heard }
      : hint('Listening. Pause when you are done, or press Send.');
  }
  if (speakingAgentId && spokenWords) {
    return { speaker: nameOf(speakingAgentId), text: spokenWords };
  }
  if (!meeting.live) {
    return hint(
      'This meeting has ended. A meeting also ends by itself after 20 minutes without you, and after 3 hours.',
    );
  }
  if (sending) return hint('Sending…');
  if (busy) {
    const next = participants.find(({ waitingTurn }) => waitingTurn === 'open');
    return hint(`Waiting for ${next?.name ?? 'an answer'}…`);
  }
  const last = entries.at(-1);
  if (last?.fromAgent) return { speaker: last.speaker ?? 'A former agent', text: last.body };
  if (!meeting.canSpeak) return hint('You can follow this meeting, but not speak in it.');
  if (participants.every(isAbsent)) return hint('No agent is here yet. Bring one in first.');
  if (target) return hint(`Press Speak. Only ${nameOf(target)} answers.`);
  const discussed = meeting.maxRounds > 0 && rounds > 1 && participants.length > 1;
  return hint(
    discussed
      ? `Press Speak. The agents then discuss, ${answersIn(meeting, rounds)} answers. Begin with a name to ask only that agent.`
      : participants.length > 1
        ? 'Press Speak. Begin with a name to ask only that agent.'
        : 'Press Speak and say something.',
  );
}

/** The words of whoever speaks, or what happens now. */
export function Caption({ conversation }: { conversation: Conversation }) {
  const { speaker, text } = captionOf(conversation);
  const { meeting, sending, mic, stopDiscussion } = conversation;
  const othersWait = meeting.participants.some(({ waitingTurn }) => waitingTurn === 'queued');
  return (
    <div className="flex min-h-[4.75rem] items-center gap-3 rounded-2xl border bg-card px-4 py-2.5 leading-snug">
      <div role="status" className="min-w-0 flex-1">
        {speaker ? <p className="text-sm font-medium wrap-anywhere text-gold">{speaker}</p> : null}
        <p
          dir="auto"
          lang={speaker ? conversation.meeting.language : undefined}
          className="line-clamp-3 wrap-anywhere"
        >
          {text}
        </p>
      </div>
      {meeting.live && meeting.canSpeak && othersWait && !mic.listening ? (
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0"
          disabled={sending}
          onClick={() => {
            void stopDiscussion();
          }}
        >
          Stop here
        </Button>
      ) : null}
    </div>
  );
}
