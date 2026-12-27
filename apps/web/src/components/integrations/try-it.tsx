import { SCOPE_LABELS, type AgentScope } from '@platform/contracts';
import type { TestPrompt } from '@platform/integration';
import { ConnectionTest } from '@/components/connections/connection-test';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyBlock } from './copy-block';

interface TryItProps {
  name: string;
  /** Where to paste the requests. */
  hint: string;
  prompts: readonly TestPrompt[];
  scopes: readonly AgentScope[];
}

/** Checks our side from here, and gives the person what to ask the agent for the other side. */
export function TryIt({ name, hint, prompts, scopes }: TryItProps) {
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
            <CardTitle>{name} itself</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            <p>
              Only {name} can start a call. {hint}
            </p>
            {prompts.map(({ title, scopes: needed, prompt }) => {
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
