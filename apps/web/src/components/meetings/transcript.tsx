import type { MeetingEntry, MeetingLanguage } from '@platform/contracts';
import { useEffect, useRef } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { seconds } from './labels';

interface TranscriptProps {
  entries: MeetingEntry[];
  language: MeetingLanguage;
  /** What the microphone has understood so far. */
  heard: string;
}

/** Everything that was said. Text from agents is shown as plain text. */
export function Transcript({ entries, language, heard }: TranscriptProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [entries.length, heard]);
  return (
    <div
      ref={box}
      role="log"
      aria-label="What was said"
      tabIndex={0}
      className="h-96 overflow-y-auto rounded-lg border bg-card p-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {entries.length === 0 && !heard ? (
        <p className="text-sm text-muted-foreground">Nothing has been said yet.</p>
      ) : null}
      <ul className="space-y-4">
        {entries.map(({ id, fromAgent, speaker, body, kind, answerMs }) => (
          <li key={id} className={cn('flex flex-col gap-1', !fromAgent && 'items-end')}>
            <p className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere text-muted-foreground">
              {speaker ?? (fromAgent ? 'A former agent' : 'You')}
              {answerMs === null ? null : <span>after {seconds(answerMs)}</span>}
              {kind === 'summary' ? <Badge>Summary</Badge> : null}
            </p>
            <p
              dir="auto"
              lang={language}
              className={cn(
                'max-w-[85%] rounded-lg px-4 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap',
                fromAgent ? 'bg-muted' : 'bg-primary text-primary-foreground',
              )}
            >
              {body}
            </p>
          </li>
        ))}
        {heard ? (
          <li className="flex flex-col items-end gap-1">
            <p className="text-sm text-muted-foreground">You, speaking…</p>
            <p
              dir="auto"
              lang={language}
              className="max-w-[85%] rounded-lg border border-dashed px-4 py-2.5 wrap-anywhere"
            >
              {heard}
            </p>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
