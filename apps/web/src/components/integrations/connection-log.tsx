import type { ConnectionStep } from '@platform/contracts';
import { LocalTime } from '@/components/connections/local-time';
import { Card } from '@/components/ui/card';

const STEP_LABELS: Readonly<Record<ConnectionStep['step'], string>> = {
  initialized: 'MCP session opened',
  tools_listed: 'Tools listed',
};

export function ConnectionLog({ steps }: { steps: ConnectionStep[] }) {
  return (
    <section aria-labelledby="connection-log" className="space-y-3">
      <div className="space-y-1">
        <h2 id="connection-log" className="text-xl font-semibold">
          Connection log
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Protocol steps after an accepted sign-in. Names and versions are what the client says
          about itself.
        </p>
      </div>
      {steps.length === 0 ? (
        <p className="text-sm">No client has connected.</p>
      ) : (
        <Card>
          <ul className="divide-y">
            {steps.map((entry) => (
              <li
                key={`${entry.credentialId}-${entry.step}`}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium">{STEP_LABELS[entry.step]}</p>
                  <p className="wrap-anywhere text-muted-foreground">
                    {[entry.clientName ?? 'No client name', entry.clientVersion]
                      .filter(Boolean)
                      .join(' ')}
                    {entry.protocolVersion ? `, protocol ${entry.protocolVersion}` : ''}
                  </p>
                </div>
                <p className="text-muted-foreground">
                  {entry.occurrences === 1 ? 'Once' : `${entry.occurrences} times`}, last{' '}
                  <LocalTime at={entry.lastAt} />
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}
