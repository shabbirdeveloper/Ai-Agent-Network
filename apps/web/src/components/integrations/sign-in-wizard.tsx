import {
  AGENT_TOOLS,
  AGENT_TOOL_NAMES,
  PROVIDER_CATALOG,
  SCOPE_LABELS,
  type AgentGrant,
  type AgentLink,
  type ConnectionStep,
} from '@platform/contracts';
import { endpointProblem, type IntegrationGuide } from '@platform/integration';
import { LocalTime } from '@/components/connections/local-time';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { CopyBlock } from './copy-block';
import { SignalList, Step, connectionSignals, isLiveAccess } from './wizard-steps';

interface SignInWizardProps {
  guide: IntegrationGuide;
  link: AgentLink;
  /** The provider itself signed in and completed a ping. */
  verified: boolean;
  endpoint: string;
  grants: AgentGrant[];
  steps: ConnectionStep[];
  now: Date;
}

/** The guided connection for a provider that signs in with OAuth. */
export function SignInWizard({
  guide,
  link,
  verified,
  endpoint,
  grants,
  steps,
  now,
}: SignInWizardProps) {
  const { name, settings, setupHelp } = guide;
  const { vendor } = PROVIDER_CATALOG[guide.provider];
  // A sign-in by some other app is no progress towards connecting this provider.
  const live = grants.filter((grant) => grant.providerConfirmed && isLiveAccess(grant, now));
  const hasAccess = live.length > 0;
  const { signals } = connectionSignals(live, steps, hasAccess ? link.pingVerifiedAt : null);
  const problem = endpointProblem(endpoint, { name, vendor });
  const current = verified ? null : hasAccess ? 5 : 2;
  const step = (number: number, done: boolean) => ({ number, done, current: current === number });

  return (
    <section aria-labelledby="connect-provider" className="space-y-3">
      <div className="space-y-1">
        <h2 id="connect-provider" className="text-xl font-semibold">
          {verified ? 'Connect again' : `Connect ${name}`}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          {name} counts as verified only after it has called the ping tool with live access. We
          never ask for your {vendor} password.
          {verified ? ' You need these steps only to change permissions or to start over.' : ''}
        </p>
      </div>
      <Card>
        <ol className="divide-y">
          <Step {...step(1, true)} title="Register the agent">
            <p>
              Registered as {link.agentName} in {link.organizationName}.
            </p>
          </Step>
          <Step {...step(2, hasAccess)} title="Copy the server address">
            {problem ? (
              <Alert role="note">
                <AlertTitle>{name} cannot connect to this address yet</AlertTitle>
                <p>{problem} The server first needs a public deployment.</p>
              </Alert>
            ) : null}
            <CopyBlock label="MCP server address" text={endpoint} />
          </Step>
          <Step {...step(3, hasAccess)} title={`Add it in ${name}`}>
            <ol className="list-decimal space-y-2 pl-5">
              {guide.setupSteps.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ol>
            <p>
              <a
                href={settings.url}
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-sm py-1 font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {settings.label}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
            <details>
              <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {setupHelp.title}
              </summary>
              <ul className="list-disc space-y-2 pt-3 pl-5">
                {setupHelp.items.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </details>
          </Step>
          <Step {...step(4, hasAccess)} title="Approve it here">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Check that access goes to <strong>{guide.signInHost}</strong>. If the page names
                another address, deny it.
              </li>
              <li>Choose {link.agentName}.</li>
              <li>
                Tick “{SCOPE_LABELS['mcp:ping']}”, because the next step needs it. Tick anything
                else only if you want to allow it. Nothing is ticked in advance.
              </li>
              <li>Press Approve.</li>
            </ol>
            <details>
              <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                What each permission opens
              </summary>
              <dl className="grid gap-x-6 gap-y-3 pt-3 sm:grid-cols-2">
                {AGENT_TOOL_NAMES.map((tool) => (
                  <div key={tool}>
                    <dt>{SCOPE_LABELS[AGENT_TOOLS[tool]]}</dt>
                    <dd className="text-muted-foreground">
                      <code>{tool}</code>
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </Step>
          <Step {...step(5, verified)} title={`Ask ${name} to run ping`}>
            <p>{guide.promptHint}</p>
            {guide.prompts.slice(0, 1).map(({ title, prompt }) => (
              <CopyBlock key={title} label={`first request for ${name}`} text={prompt} />
            ))}
            <p>These fill in when the server receives real calls from {name}.</p>
            <SignalList signals={signals} />
          </Step>
          <Step {...step(6, verified)} title="Verified">
            {verified && link.pingVerifiedAt ? (
              <p>
                The ping arrived <LocalTime at={link.pingVerifiedAt} />.
              </p>
            ) : (
              <p>This finishes by itself after the first successful ping.</p>
            )}
          </Step>
        </ol>
      </Card>
    </section>
  );
}
