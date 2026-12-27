import type { Organization } from '@platform/contracts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { webEnvironment } from '@/lib/env';
import { isLoopback } from '@/lib/loopback';
import { CreateOrganizationForm, RegisterAgentForm } from './registration-forms';

/** The two steps to connect an agent: register it here, then add our address on its side. */
export function ConnectAgent({ organizations }: { organizations: Organization[] }) {
  const { mcpUrl } = webEnvironment();
  return (
    <section aria-labelledby="connect-agent" className="space-y-3">
      <h2 id="connect-agent" className="text-xl font-semibold">
        Connect an agent
      </h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="rounded-2xl shadow-raised">
          <CardHeader>
            <CardTitle>
              {organizations.length > 0 ? '1. Register it here' : 'Create an organization first'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {organizations.length > 0 ? (
              <RegisterAgentForm
                organizations={organizations.map(({ id, name }) => ({ id, name }))}
              />
            ) : (
              <CreateOrganizationForm />
            )}
          </CardContent>
        </Card>
        <Card className="rounded-2xl shadow-raised">
          <CardHeader>
            <CardTitle>2. Add this address in the agent’s settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <code className="block rounded-md bg-muted px-3 py-2 text-base wrap-anywhere">
                {mcpUrl}/mcp
              </code>
            </p>
            <p className="text-muted-foreground">
              Add it as a custom MCP connector with OAuth sign-in. The agent then sends you back
              here to approve the connection.
            </p>
            {isLoopback(mcpUrl) ? (
              <p className="text-muted-foreground">
                This address works only on this computer. Muse, Duet and Dots run in their vendors’
                clouds and cannot reach it until the server has a public address.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
