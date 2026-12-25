import { isSimulatedClient, type AgentLink } from '@platform/contracts';
import { museState, nextStep } from '@platform/muse';
import { STATE_LABELS } from '@/components/connections/labels';
import { LocalTime } from '@/components/connections/local-time';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const when = (at: string | null | undefined) => (at ? <LocalTime at={at} /> : 'None yet');

/** States what was recorded about a Muse agent, and what to do next. */
export function StatusCard({ link }: { link: AgentLink }) {
  const state = museState(link);
  const { label, variant, meaning } = STATE_LABELS[state];
  const simulated = isSimulatedClient(link.clientName);
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Connection status</CardTitle>
          <CardDescription>
            {state === 'pending_verification' ? 'It has not completed a ping yet.' : meaning}
          </CardDescription>
        </div>
        <Badge variant={simulated ? 'neutral' : variant}>
          {simulated ? `Simulated: ${label.toLowerCase()}` : label}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {simulated ? (
          <Alert role="note">
            <AlertTitle>This is a test client, not Muse</AlertTitle>
            <p>
              The connected client calls itself <code>{link.clientName}</code>. It is part of this
              project’s own tests.
            </p>
          </Alert>
        ) : null}
        <p className="empty:hidden">{nextStep(link)}</p>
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
