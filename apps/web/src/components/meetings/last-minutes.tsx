import type { MinutesOfMeeting } from '@platform/contracts';
import Link from 'next/link';
import { LocalTime } from '@/components/connections/local-time';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Extra } from '@/lib/meetings';
import { Minutes } from './minutes';

/** The minutes of the newest meeting that has ended. Nothing before the first one. */
export function LastMinutes({ last }: { last: Extra<MinutesOfMeeting | null> }) {
  if (last.ok && !last.value) return null;
  return (
    <section aria-labelledby="last-minutes" className="space-y-3">
      <h2 id="last-minutes" className="text-xl font-semibold">
        Minutes of the last meeting
      </h2>
      <Card>
        {last.ok && last.value ? (
          <>
            <CardHeader className="block space-y-1">
              <CardTitle className="wrap-anywhere" dir="auto">
                <Link
                  href={`/meetings/${last.value.organizationId}/${last.value.meetingId}`}
                  className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {last.value.topic}
                </Link>
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                <LocalTime at={last.value.createdAt} />
              </p>
            </CardHeader>
            <CardContent>
              <Minutes {...last.value} />
            </CardContent>
          </>
        ) : (
          <p className="p-5 text-sm text-muted-foreground">
            The minutes could not be loaded. Reload the page to try again.
          </p>
        )}
      </Card>
    </section>
  );
}
