import type { SecurityEvent, ToolActivity } from '@platform/contracts';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EVENT_LABELS, OUTCOME_LABELS } from './labels';
import { LocalTime } from './local-time';

const pageLink = 'font-medium text-primary underline underline-offset-4';

interface ActivityHistoryProps {
  path: string;
  activity: ToolActivity[];
  nextBefore: string | null;
  /** False on an older page. */
  newest: boolean;
}

export function ActivityHistory({ path, activity, nextBefore, newest }: ActivityHistoryProps) {
  return (
    <section aria-labelledby="tool-activity" className="space-y-3">
      <div className="space-y-1">
        <h2 id="tool-activity" className="text-xl font-semibold">
          Tool activity
        </h2>
        <p className="text-sm text-muted-foreground">
          What the server recorded. The content of a call is not kept here.
        </p>
      </div>
      {activity.length === 0 ? (
        <p className="text-sm">No tool has been called.</p>
      ) : (
        <Card>
          <ul className="divide-y">
            {activity.map((call) => {
              const { label, variant } = OUTCOME_LABELS[call.outcome];
              return (
                <li
                  key={call.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p>
                      <code className="wrap-anywhere">{call.tool}</code>
                    </p>
                    <p className="text-muted-foreground">
                      <LocalTime at={call.createdAt} />
                      {call.durationMs === null ? '' : `, ${call.durationMs} ms`}
                      {call.authMethod === 'oauth' ? ', OAuth' : ', fixed credential'}
                      {call.replayed ? ', repeated request' : ''}
                      {call.errorCode ? `, ${call.errorCode}` : ''}
                    </p>
                  </div>
                  <Badge variant={variant}>{label}</Badge>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {nextBefore || !newest ? (
        <nav aria-label="Tool activity pages" className="flex gap-6 text-sm">
          {newest ? null : (
            <Link href={path} className={pageLink}>
              Newest calls
            </Link>
          )}
          {nextBefore ? (
            <Link href={`${path}?before=${nextBefore}`} className={pageLink}>
              Older calls
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

export function SecurityEvents({ events }: { events: SecurityEvent[] }) {
  return (
    <section aria-labelledby="refused-attempts" className="space-y-3">
      <div className="space-y-1">
        <h2 id="refused-attempts" className="text-xl font-semibold">
          Refused attempts
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Failed sign-ins and blocked calls, counted per hour. An attempt with an unknown key cannot
          be tied to an agent, so it is not listed.
        </p>
      </div>
      {events.length === 0 ? (
        <p className="text-sm">Nothing has been refused.</p>
      ) : (
        <Card>
          <ul className="divide-y">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium">{EVENT_LABELS[event.kind]}</p>
                  {event.detail ? (
                    <p className="wrap-anywhere text-muted-foreground">
                      <code>{event.detail}</code>
                    </p>
                  ) : null}
                </div>
                <p className="text-muted-foreground">
                  {event.occurrences === 1 ? 'Once' : `${event.occurrences} times`}, last{' '}
                  <LocalTime at={event.lastSeenAt} />
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}
