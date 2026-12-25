import {
  AGENT_TOOLS,
  SCOPE_LABELS,
  type AgentCredentialSummary,
  type AgentGrant,
  type AgentLink,
  type ConnectionStep,
} from '@platform/contracts';
import {
  MUSE_ALWAYS,
  MUSE_AUTH_METHODS,
  MUSE_TOOLS,
  endpointProblem,
  isMuseVerified,
  setupMessage,
  type MuseAuthMethod,
  type MuseOAuthDetails,
} from '@platform/muse';
import { Circle, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LocalTime } from '@/components/connections/local-time';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { AgentReference } from '@/lib/connections';
import { cn } from '@/lib/utils';
import { CopyBlock } from './copy-block';
import { CredentialForm } from './forms';
import { StepDetails } from './step-details';

interface StepProps {
  number: number;
  title: string;
  done: boolean;
  current: boolean;
  children: ReactNode;
}

function Step({ number, title, done, current, children }: StepProps) {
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

const METHODS = Object.keys(MUSE_AUTH_METHODS) as MuseAuthMethod[];

function MethodChoice({ path, method }: { path: string; method: MuseAuthMethod }) {
  return (
    <nav aria-label="How Muse signs in" className="grid gap-3 sm:grid-cols-2">
      {METHODS.map((id) => {
        const { label, evidence, note } = MUSE_AUTH_METHODS[id];
        const chosen = id === method;
        return (
          <Link
            key={id}
            href={`${path}?method=${id}`}
            scroll={false}
            aria-current={chosen ? 'true' : undefined}
            className={cn(
              'space-y-1 rounded-md border p-4 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              chosen ? 'border-primary bg-secondary' : 'bg-card hover:bg-accent',
            )}
          >
            <span className="block font-medium">
              {label}
              {id === 'oauth' ? ', try this first' : `, ${evidence}`}
            </span>
            <span className={cn('block', chosen ? 'text-foreground' : 'text-muted-foreground')}>
              {note}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

const ToolList = () => (
  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
    {MUSE_TOOLS.map((tool) => (
      <div key={tool}>
        <dt>
          <code>{tool}</code>
        </dt>
        <dd className="text-muted-foreground">{SCOPE_LABELS[AGENT_TOOLS[tool]]}</dd>
      </div>
    ))}
  </dl>
);

const always = MUSE_ALWAYS.map((scope) => `“${SCOPE_LABELS[scope]}”`).join(' and ');

function SignalList({ signals }: { signals: { label: string; at: string | null }[] }) {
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

interface WizardProps {
  agent: AgentReference;
  link: AgentLink;
  method: MuseAuthMethod;
  path: string;
  endpoint: string;
  oauth: MuseOAuthDetails;
  grants: AgentGrant[];
  credentials: AgentCredentialSummary[];
  steps: ConnectionStep[];
  now: Date;
}

/** The guided connection. Every "Done" comes from something the server recorded. */
export function ConnectionWizard({
  agent,
  link,
  method,
  path,
  endpoint,
  oauth,
  grants,
  credentials,
  steps,
  now,
}: WizardProps) {
  const isLive = (access: { revokedAt: string | null; expiresAt: string }) =>
    !access.revokedAt && new Date(access.expiresAt) > now;
  const live = (method === 'oauth' ? grants : credentials).filter(isLive);
  const liveIds = new Set(live.map(({ id }) => id));
  const reached = (step: ConnectionStep['step']) =>
    steps.find((entry) => entry.step === step && liveIds.has(entry.credentialId))?.firstAt ?? null;
  const signedInAt = live.find(({ lastUsedAt }) => lastUsedAt)?.lastUsedAt ?? null;

  const problem = endpointProblem(endpoint);
  const hasAccess = live.length > 0;
  const verified = isMuseVerified(link);
  // With a token, the access comes before the setup in Muse. With sign-in, it is the result of it.
  const waitingStep = method === 'oauth' ? 4 : 3;
  const accessStep = method === 'oauth' || signedInAt ? 6 : 4;
  const current = verified ? null : hasAccess ? accessStep : waitingStep;
  const step = (number: number, done: boolean) => ({ number, done, current: current === number });

  return (
    <section aria-labelledby="connect-muse" className="space-y-3">
      <div className="space-y-1">
        <h2 id="connect-muse" className="text-xl font-semibold">
          {verified ? 'Connect again' : 'Connect Muse'}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Muse counts as verified only after it has called the ping tool with live access. We never
          ask for your Meta password.
        </p>
      </div>
      <MethodChoice path={path} method={method} />
      <Card>
        <ol className="divide-y">
          <Step {...step(1, true)} title="Register the agent">
            <p>
              Registered as {link.agentName} in {link.organizationName}.
            </p>
          </Step>
          <Step {...step(2, hasAccess)} title="Choose what Muse may do">
            <ToolList />
            {method === 'oauth' ? (
              <p>
                You tick these on the approval page when Muse signs in. Nothing is ticked in
                advance. Tick {always} at least, because the check in step 6 needs it. Allow
                messages and results only if you want them.
              </p>
            ) : (
              <p>You tick these in step 3. Only {always} are always included.</p>
            )}
          </Step>
          <Step {...step(3, hasAccess)} title="Create its access">
            {method === 'oauth' ? (
              <p>
                Nothing to create. When you approve the sign-in, Muse receives its own access. It
                can be revoked at any time and is never shown to you.
              </p>
            ) : (
              <>
                {hasAccess ? <p>A token is active. Creating another one ends it at once.</p> : null}
                <CredentialForm agent={agent} keepPermissions={false} />
              </>
            )}
          </Step>
          <Step {...step(4, hasAccess && signedInAt !== null)} title="Copy the setup message">
            {problem ? (
              <Alert role="note">
                <AlertTitle>Muse cannot connect to this address yet</AlertTitle>
                <p>{problem} The server first needs a public deployment.</p>
              </Alert>
            ) : null}
            <div className="space-y-1.5">
              <p className="font-medium">MCP server address</p>
              <CopyBlock label="MCP server address" text={endpoint} />
            </div>
            <div className="space-y-1.5">
              <p className="font-medium">Message for Muse</p>
              <CopyBlock label="message for Muse" text={setupMessage(endpoint, method)} />
            </div>
          </Step>
          <Step {...step(5, signedInAt !== null)} title="Set it up in Muse">
            <ol className="list-decimal space-y-2 pl-5">
              <li>Open Muse and paste the message from step 4 into a chat.</li>
              {method === 'oauth' ? (
                <>
                  <li>Muse shows a connect card. Press connect. You come back to this platform.</li>
                  <li>
                    Check the app name, choose {link.agentName}, tick the permissions and approve.
                  </li>
                </>
              ) : (
                <li>
                  Muse asks for the token in its secure credential prompt. Paste it there. If Muse
                  asks for it in the chat instead, stop and use sign-in.
                </li>
              )}
              <li>
                Under Settings, Permissions, keep “Ask for some actions”, so that Muse asks you
                before it writes anything.
              </li>
            </ol>
            {method === 'oauth' ? (
              <details>
                <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  If Muse asks for a Client ID
                </summary>
                <div className="space-y-4 pt-3">
                  <p>
                    Muse normally registers itself. If it shows a form instead, enter these values
                    and leave the client secret empty.
                  </p>
                  {(
                    [
                      ['Client ID', oauth.clientId],
                      ['Authorization URL', oauth.authorizationUrl],
                      ['Token URL', oauth.tokenUrl],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="space-y-1.5">
                      <p className="font-medium">{label}</p>
                      <CopyBlock label={label} text={value} />
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </Step>
          <Step {...step(6, verified)} title="Wait for Muse to call">
            <p>These fill in when the server receives real calls from the connected client.</p>
            <SignalList
              signals={[
                { label: 'Access used', at: signedInAt },
                { label: 'MCP session opened', at: reached('initialized') },
                { label: 'Tools listed', at: reached('tools_listed') },
                { label: 'Ping completed', at: link.pingVerifiedAt },
              ]}
            />
          </Step>
          <Step {...step(7, verified)} title="Verified">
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
