import type { MeetingEntry, MeetingLanguage, MeetingParticipant } from '@platform/contracts';
import { useEffect, useRef } from 'react';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { seconds } from './labels';

interface TranscriptProps {
  entries: MeetingEntry[];
  participants: MeetingParticipant[];
  language: MeetingLanguage;
  /** What the microphone has understood so far. */
  heard: string;
}

/** Everything that was said. Text from agents is shown as plain text. */
export function Transcript({ entries, participants, language, heard }: TranscriptProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [entries.length, heard]);
  const providerOf = (agentId: string | null) =>
    participants.find((participant) => participant.agentId === agentId)?.provider;
  return (
    <div
      ref={box}
      role="log"
      aria-label="What was said"
      tabIndex={0}
      className="min-h-40 flex-1 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      {entries.length === 0 && !heard ? (
        <p className="text-sm text-muted-foreground">Nothing has been said yet.</p>
      ) : null}
      <ul className="space-y-4">
        {entries.map(({ id, fromAgent, agentId, speaker, body, kind, answerMs, isMinutes }) => {
          const provider = providerOf(agentId);
          return (
            <li key={id} className={cn('flex flex-col gap-1', !fromAgent && 'items-end')}>
              <p className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere text-muted-foreground">
                {fromAgent && provider ? (
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white">
                    <ProviderLogo provider={provider} className="size-4" />
                  </span>
                ) : null}
                <span className="font-medium text-foreground">
                  {speaker ?? (fromAgent ? 'A former agent' : 'You')}
                </span>
                {answerMs === null ? null : <span>after {seconds(answerMs)}</span>}
                {isMinutes ? (
                  <Badge>Minutes</Badge>
                ) : kind === 'summary' ? (
                  <Badge>Summary</Badge>
                ) : null}
              </p>
              <p
                dir="auto"
                lang={language}
                className={cn(
                  'max-w-[88%] rounded-2xl px-4 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap',
                  fromAgent
                    ? 'rounded-tl-sm bg-muted'
                    : 'rounded-tr-sm bg-primary text-primary-foreground',
                )}
              >
                {body}
              </p>
            </li>
          );
        })}
        {heard ? (
          <li className="flex flex-col items-end gap-1">
            <p className="text-sm text-muted-foreground">You, speaking…</p>
            <p
              dir="auto"
              lang={language}
              className="max-w-[88%] rounded-2xl rounded-tr-sm border border-dashed px-4 py-2.5 wrap-anywhere"
            >
              {heard}
            </p>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
