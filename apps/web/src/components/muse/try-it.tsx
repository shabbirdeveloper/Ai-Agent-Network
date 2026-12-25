import { SCOPE_LABELS, type AgentScope } from '@platform/contracts';
import { TEST_PROMPTS } from '@platform/muse';
import { ConnectionTest } from '@/components/connections/connection-test';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyBlock } from './copy-block';

/** Checks our side from here, and gives the person what to ask Muse for the other side. */
export function TryIt({ scopes }: { scopes: readonly AgentScope[] }) {
  return (
    <section aria-labelledby="test-connection" className="space-y-3">
      <h2 id="test-connection" className="text-xl font-semibold">
        Test the connection
      </h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Our server</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <ConnectionTest />
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Muse itself</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            <p>Only Muse can start a call. Paste these into your Muse chat.</p>
            {TEST_PROMPTS.map(({ title, scopes: needed, prompt }) => {
              const missing = needed.filter((scope) => !scopes.includes(scope));
              return (
                <div key={title} className="space-y-1.5">
                  <p className="font-medium">{title}</p>
                  <CopyBlock label={`request: ${title}`} text={prompt} />
                  {missing.length > 0 ? (
                    <p className="text-muted-foreground">
                      Not allowed now: {missing.map((scope) => SCOPE_LABELS[scope]).join('; ')}.
                    </p>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
