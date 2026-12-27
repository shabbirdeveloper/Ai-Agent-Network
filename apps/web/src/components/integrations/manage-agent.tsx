import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AgentReference } from '@/lib/connections';
import { DisconnectForm, RenameForm } from './forms';

interface ManageAgentProps {
  agent: AgentReference;
  name: string;
  hasAccess: boolean;
  /** How to remove the connector on the provider's side. */
  removal: string;
  /** Cards that only one provider needs. */
  children?: ReactNode;
}

export function ManageAgent({ agent, name, hasAccess, removal, children }: ManageAgentProps) {
  return (
    <section aria-labelledby="manage" className="space-y-3">
      <h2 id="manage" className="text-xl font-semibold">
        Manage this agent
      </h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Name</CardTitle>
          </CardHeader>
          <CardContent>
            <RenameForm agent={agent} name={name} />
          </CardContent>
        </Card>
        {children}
        <Card className="min-w-0">
          <CardHeader>
            <div>
              <CardTitle>Disconnect</CardTitle>
              <CardDescription>
                Ends every sign-in and token at once. The history stays. {removal}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {hasAccess ? (
              <DisconnectForm agent={agent} name={name} />
            ) : (
              <p className="text-sm">Nothing is connected.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
