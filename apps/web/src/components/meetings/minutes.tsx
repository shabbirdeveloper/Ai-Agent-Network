import type { MeetingLanguage, MeetingMinutes } from '@platform/contracts';
import { ProviderLogo } from '@/components/agents/provider-logo';

interface MinutesProps {
  minutes: MeetingMinutes | null;
  /** The agent that is writing them now. */
  minutesBy: string | null;
  language: MeetingLanguage;
}

/** The minutes of one meeting, always with the name of the agent that wrote them. */
export function Minutes({ minutes, minutesBy, language }: MinutesProps) {
  if (minutesBy !== null) {
    return (
      <p role="status" className="text-sm wrap-anywhere text-muted-foreground">
        {minutesBy} is writing the minutes. This can take a few minutes.
      </p>
    );
  }
  if (!minutes) {
    return (
      <p className="text-sm text-muted-foreground">
        No minutes. No agent stayed to write them, but everything that was said is saved in the
        meeting.
      </p>
    );
  }
  const { body, author, provider, atEnd } = minutes;
  const writer = author ?? 'a former agent';
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-sm wrap-anywhere text-muted-foreground">
        {provider ? (
          <span className="grid size-6 shrink-0 place-items-center rounded-full border bg-white">
            <ProviderLogo provider={provider} className="size-4" />
          </span>
        ) : null}
        {atEnd ? `Written by ${writer}` : `Summary by ${writer}, asked for during the meeting`}
      </p>
      <p dir="auto" lang={language} className="leading-relaxed wrap-anywhere whitespace-pre-wrap">
        {body}
      </p>
    </div>
  );
}
