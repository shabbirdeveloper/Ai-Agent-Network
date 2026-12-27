import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const code = 'block overflow-x-auto rounded-md bg-muted px-3 py-2 whitespace-pre';

export function SetupInstructions({ endpoint }: { endpoint: string }) {
  return (
    <section aria-labelledby="setup" className="space-y-3">
      <h2 id="setup" className="text-xl font-semibold">
        Set up a connection
      </h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>With OAuth sign-in</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>
                <Link href="/agents" className="font-medium text-primary underline">
                  Register the agent
                </Link>
                .
              </li>
              <li>In the agent’s settings, add the server address as a custom MCP connector.</li>
              <li>The agent sends you back here. Choose the agent and what it may do.</li>
              <li>
                Ask the agent to run the <code>ping</code> tool. It needs the permission “Test the
                connection”. The agent then shows as recently active.
              </li>
            </ol>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>With a fixed credential</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              For local testing. Open the agent, create a credential, and give both values to a
              client that speaks Streamable HTTP:
            </p>
            <p className="font-medium">Example, not a real credential</p>
            <pre
              tabIndex={0}
              role="group"
              aria-label="Example client settings"
              className={code}
            >{`URL: ${endpoint}
Authorization: Bearer YOUR_CREDENTIAL`}</pre>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
