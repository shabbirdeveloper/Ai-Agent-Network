import type { MeetingMemory } from '@platform/contracts';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { LocalTime } from '@/components/connections/local-time';
import { Card } from '@/components/ui/card';
import type { Extra } from '@/lib/meetings';
import { Minutes } from './minutes';

function said({ statementCount }: MeetingMemory) {
  if (statementCount === 0) return 'Said nothing';
  return `Said ${statementCount} ${statementCount === 1 ? 'thing' : 'things'}`;
}

function MemoryItem({ memory, open }: { memory: MeetingMemory; open: boolean }) {
  const { topic, agentName, createdAt, language, statements, statementCount } = memory;
  return (
    <li>
      <details open={open} className="group">
        <summary className="flex cursor-pointer list-none items-center gap-4 p-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 space-y-0.5">
            <span dir="auto" className="block font-semibold wrap-anywhere">
              {topic}
            </span>
            <span className="block text-sm wrap-anywhere text-muted-foreground">
              {agentName}, <LocalTime at={createdAt} />. {said(memory)}.
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-5 px-5 pb-5">
          {statements.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold wrap-anywhere">What {agentName} said</h3>
              {statementCount > statements.length ? (
                <p className="text-sm text-muted-foreground">
                  The last {statements.length}. The rest is in the meeting.
                </p>
              ) : null}
              <ul className="space-y-2">
                {statements.map(({ id, body }) => (
                  <li
                    key={id}
                    dir="auto"
                    lang={language}
                    className="rounded-xl bg-muted px-4 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap"
                  >
                    {body}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Minutes</h3>
            <Minutes {...memory} />
          </div>
          <Link
            href={`/meetings/${memory.organizationId}/${memory.meetingId}`}
            className="inline-block rounded-sm text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Open the whole meeting
          </Link>
        </div>
      </details>
    </li>
  );
}

interface MeetingMemorySectionProps {
  /** The provider's short name, such as Muse. */
  name: string;
  memory: Extra<MeetingMemory[]>;
}

/** What the agents of one provider keep from their meetings. */
export function MeetingMemorySection({ name, memory }: MeetingMemorySectionProps) {
  return (
    <section aria-labelledby="meeting-memory" className="space-y-3">
      <div className="space-y-1">
        <h2 id="meeting-memory" className="text-xl font-semibold">
          Meeting memory
        </h2>
        <p className="text-sm text-muted-foreground">
          What {name} said in your meetings, saved here. When {name} speaks for the first time in a
          new meeting, it gets the last three back. This is not the memory inside the {name} app.
        </p>
      </div>
      <Card>
        {!memory.ok ? (
          <p className="p-5 text-sm text-muted-foreground">
            The memory could not be loaded. Reload the page to try again.
          </p>
        ) : memory.value.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">
            Nothing yet. It fills up when {name} joins a meeting.
          </p>
        ) : (
          <ul className="divide-y">
            {memory.value.map((item, index) => (
              <MemoryItem
                key={`${item.agentId} ${item.meetingId}`}
                memory={item}
                open={index === 0}
              />
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
