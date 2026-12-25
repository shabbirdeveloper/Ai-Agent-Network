'use client';

import { CircleCheck, CircleX } from 'lucide-react';
import { useState, useTransition } from 'react';
import { testEndpointAction } from '@/app/(dashboard)/connections/actions';
import { Button } from '@/components/ui/button';
import type { EndpointCheck } from '@/lib/connections';

export function ConnectionTest() {
  const [checks, setChecks] = useState<EndpointCheck[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const run = () => {
    startTransition(async () => {
      try {
        setChecks(await testEndpointAction());
        setFailed(false);
      } catch {
        setChecks(null);
        setFailed(true);
      }
    });
  };
  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={run}>
        {pending ? 'Testing…' : 'Test the server'}
      </Button>
      <div role="status" className="space-y-3 empty:hidden">
        {failed ? <p className="text-destructive">The test could not run. Try again.</p> : null}
        {checks ? (
          <>
            <ul className="space-y-2">
              {checks.map(({ name, passed, detail }) => {
                const Icon = passed ? CircleCheck : CircleX;
                return (
                  <li key={name} className="flex gap-2">
                    <Icon
                      aria-hidden="true"
                      className={`mt-0.5 size-4 shrink-0 ${passed ? 'text-line-live-text' : 'text-destructive'}`}
                    />
                    <span className="min-w-0 wrap-anywhere">
                      <span className="font-medium">
                        {passed ? 'Passed' : 'Failed'}: {name}.
                      </span>{' '}
                      <span className="text-muted-foreground">{detail}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="text-muted-foreground">
              Tested from this dashboard, without signing in. To test an agent, ask it to run the{' '}
              <code>ping</code> tool.
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
