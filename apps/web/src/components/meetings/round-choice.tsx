import { answersIn } from './labels';
import type { Conversation } from './use-conversation';
import { TALK_LIMIT } from './use-keep-talking';
import type { RoundChoice as Choice } from './use-round-choice';

function describe({ meeting, rounds, talking, talkAnswers }: Conversation): string {
  if (talking) return `${talkAnswers} of ${TALK_LIMIT} answers`;
  if (rounds === 'non-stop') return `Until you stop them, up to ${TALK_LIMIT} answers`;
  const answers = answersIn(meeting, rounds);
  return `${answers} ${answers === 1 ? 'answer' : 'answers'}`;
}

/** How long the agents discuss when everyone is asked, always in sight above the caption. */
export function RoundChoice({ conversation }: { conversation: Conversation }) {
  const { meeting, target, rounds, setRounds } = conversation;
  // One agent alone cannot discuss, and an older API has no choice.
  if (meeting.participants.length < 2 || meeting.maxRounds === 0 || target) return null;
  const choices: Choice[] = [
    ...Array.from({ length: meeting.maxRounds }, (_, index) => index + 1),
    'non-stop',
  ];
  return (
    <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <legend className="sr-only">Rounds of discussion</legend>
      <span aria-hidden="true" className="font-medium">
        Rounds
      </span>
      <span className="text-hub-muted sm:order-last">{describe(conversation)}</span>
      <div className="flex rounded-full border bg-card max-sm:w-full max-sm:justify-between">
        {choices.map((choice) => (
          <label
            key={choice}
            className="grid h-11 min-w-11 cursor-pointer place-items-center rounded-full font-medium text-hub-muted hover:text-foreground has-checked:bg-hub-orbit has-checked:text-hub-to has-focus-visible:outline-2 has-focus-visible:outline-ring data-wide:px-4"
            data-wide={choice === 'non-stop' ? '' : undefined}
          >
            <input
              type="radio"
              name="rounds"
              value={choice}
              checked={choice === rounds}
              onChange={() => {
                setRounds(choice);
              }}
              className="sr-only"
            />
            {choice === 'non-stop' ? 'Non-stop' : choice}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
