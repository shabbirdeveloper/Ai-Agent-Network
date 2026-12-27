import { answersIn } from './labels';
import type { Conversation } from './use-conversation';

/** How many rounds the agents discuss when everyone is asked, always in sight above the caption. */
export function RoundChoice({ conversation }: { conversation: Conversation }) {
  const { meeting, target, rounds, setRounds } = conversation;
  // One agent alone cannot discuss, and an older API has no choice.
  if (meeting.participants.length < 2 || meeting.maxRounds === 0 || target) return null;
  const answers = answersIn(meeting, rounds);
  return (
    <fieldset className="flex items-center gap-3 text-sm">
      <legend className="sr-only">Rounds of discussion</legend>
      <span aria-hidden="true" className="font-medium">
        Rounds
      </span>
      <div className="flex rounded-full border bg-card">
        {Array.from({ length: meeting.maxRounds }, (_, index) => index + 1).map((count) => (
          <label
            key={count}
            className="grid size-11 cursor-pointer place-items-center rounded-full font-medium text-hub-muted hover:text-foreground has-checked:bg-hub-orbit has-checked:text-hub-to has-focus-visible:outline-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name="rounds"
              value={count}
              checked={count === rounds}
              onChange={() => {
                setRounds(count);
              }}
              className="sr-only"
            />
            {count}
          </label>
        ))}
      </div>
      <span role="status" className="text-hub-muted">
        {answers} {answers === 1 ? 'answer' : 'answers'}
      </span>
    </fieldset>
  );
}
