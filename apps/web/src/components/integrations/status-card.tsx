import type { AgentLink } from '@platform/contracts';
import type { ReactNode } from 'react';
import { LocalTime } from '@/components/connections/local-time';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';

const when = (at: string | null | undefined) => (at ? <LocalTime at={at} /> : 'None yet');

export interface StatusView {
  label: string;
  variant: 'neutral' | 'open' | 'live';
  meaning: string;
  /** Says who is really connected when it is not the provider. */
  notice: { title: string; text: ReactNode } | null;
  /** What to do next, or null when nothing is needed. */
  advice: string | null;
}

/** States what was recorded about an agent, and what to do next. */
export function StatusCard({ link, view }: { link: AgentLink; view: StatusView }) {
  const { label, variant, meaning, notice, advice } = view;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Connection status</CardTitle>
          <CardDescription>{meaning}</CardDescription>
        </div>
        <StatusBadge variant={variant}>{label}</StatusBadge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {notice ? (
          <Alert role="note">
            <AlertTitle>{notice.title}</AlertTitle>
            <p>{notice.text}</p>
          </Alert>
        ) : null}
        <p className="empty:hidden">{advice}</p>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="font-medium">Verified by ping</dt>
            <dd className="text-muted-foreground">{when(link.pingVerifiedAt)}</dd>
          </div>
          <div>
            <dt className="font-medium">Last verified activity</dt>
            <dd className="text-muted-foreground">
              {link.lastSuccess ? (
                <>
                  <code>{link.lastSuccess.tool}</code>, {when(link.lastSuccess.at)}
                </>
              ) : (
                'None yet'
              )}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Client name</dt>
            <dd className="wrap-anywhere text-muted-foreground">
              {link.clientName ? `${link.clientName} (says the client)` : 'None yet'}
            </dd>
          </div>
          <div>
            <dt className="font-medium">What the agent says</dt>
            <dd className="wrap-anywhere text-muted-foreground">
              {link.reportedStatus ? (
                <>
                  “{link.reportedStatus.state}
                  {link.reportedStatus.note ? `: ${link.reportedStatus.note}` : ''}”,{' '}
                  {when(link.reportedStatus.reportedAt)}. Not checked.
                </>
              ) : (
                'None yet'
              )}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
