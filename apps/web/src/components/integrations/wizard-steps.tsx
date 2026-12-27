import type { ConnectionStep } from '@platform/contracts';
import type { ReactNode } from 'react';
import { Circle, CircleCheck } from 'lucide-react';
import { LocalTime } from '@/components/connections/local-time';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { StepDetails } from './step-details';

interface StepProps {
  number: number;
  title: string;
  done: boolean;
  current: boolean;
  children: ReactNode;
}

/** One step of a guided connection. "Done" must come from something the server recorded. */
export function Step({ number, title, done, current, children }: StepProps) {
  return (
    <li aria-current={current ? 'step' : undefined}>
      <StepDetails
        current={current}
        summary={
          <>
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">
              {number}. {title}
            </span>
            {done ? <Badge variant="live">Done</Badge> : null}
            {current ? <Badge variant="open">Now</Badge> : null}
          </>
        }
      >
        {children}
      </StepDetails>
    </li>
  );
}

interface Access {
  id: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string;
}

export const isLiveAccess = (access: Pick<Access, 'revokedAt' | 'expiresAt'>, now: Date) =>
  !access.revokedAt && new Date(access.expiresAt) > now;

/** What the server has seen from access that is live now. Ended access does not count. */
export function connectionSignals(
  live: Access[],
  steps: ConnectionStep[],
  pingVerifiedAt: string | null,
) {
  const liveIds = new Set(live.map(({ id }) => id));
  const reached = (step: ConnectionStep['step']) =>
    steps.find((entry) => entry.step === step && liveIds.has(entry.credentialId))?.firstAt ?? null;
  const signedInAt = live.find(({ lastUsedAt }) => lastUsedAt)?.lastUsedAt ?? null;
  return {
    signedInAt,
    signals: [
      { label: 'Access used', at: signedInAt },
      { label: 'MCP session opened', at: reached('initialized') },
      { label: 'Tools listed', at: reached('tools_listed') },
      { label: 'Ping completed', at: pingVerifiedAt },
    ],
  };
}

/** Real calls that the server is waiting for. */
export function SignalList({ signals }: { signals: { label: string; at: string | null }[] }) {
  return (
    <ul className="space-y-2">
      {signals.map(({ label, at }) => {
        const Icon = at ? CircleCheck : Circle;
        return (
          <li key={label} className="flex gap-2">
            <Icon
              aria-hidden="true"
              className={cn(
                'mt-0.5 size-4 shrink-0',
                at ? 'text-line-live-text' : 'text-muted-foreground',
              )}
            />
            <span>
              {label}: {at ? <LocalTime at={at} /> : 'waiting'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
