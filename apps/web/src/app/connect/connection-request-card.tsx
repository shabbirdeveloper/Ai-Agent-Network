'use client';

import { PROVIDER_CATALOG, type ConnectionRequest } from '@platform/contracts';
import Link from 'next/link';
import { useActionState } from 'react';
import { ScopeChoices } from '@/components/connections/scope-choices';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { submitKeepingValues } from '@/lib/keep-form';
import { decide } from './actions';

interface ConnectionRequestCardProps {
  appName: string;
  email: string | null;
  /** The request as the app sent it. The API validates it again when it is decided. */
  query: string;
  request: Extract<ConnectionRequest, { outcome: 'ask' }>;
}

export function ConnectionRequestCard({
  appName,
  email,
  query,
  request,
}: ConnectionRequestCardProps) {
  const [state, action, pending] = useActionState(decide, { error: null });
  const { clientName, clientHost, redirectHost, loopback, scopes, offeredScopes, agents } = request;
  return (
    <Card>
      <CardContent className="space-y-5 pt-5">
        <p className="wrap-anywhere">
          <strong className="font-semibold">{clientName}</strong> wants to connect to {appName}
          {email ? `, where you are signed in as ${email}` : ''}.
        </p>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="font-medium">Who is asking</dt>
            <dd className="wrap-anywhere text-muted-foreground">
              {clientHost
                ? `The name is published by ${clientHost}.`
                : 'The app chose this name itself. Nobody has checked it.'}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Access goes to</dt>
            <dd className="wrap-anywhere text-muted-foreground">{redirectHost}</dd>
          </div>
        </dl>
        {loopback ? (
          <Alert role="note">
            <AlertTitle>This app runs on your own computer</AlertTitle>
            <p>Approve only if you started it yourself just now.</p>
          </Alert>
        ) : null}
        <form action={action} onSubmit={submitKeepingValues(action)} className="space-y-5">
          <input type="hidden" name="query" value={query} />
          {agents.length > 0 ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Which agent is this?</legend>
              {agents.map((agent) => {
                const provider = PROVIDER_CATALOG[agent.provider].name;
                return (
                  <label
                    key={agent.id}
                    className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-secondary"
                  >
                    <input
                      type="radio"
                      name="agent"
                      value={`${agent.organizationId}:${agent.id}`}
                      className="mt-1 size-4 accent-primary"
                    />
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium wrap-anywhere">{agent.displayName}</span>
                      <span className="block wrap-anywhere text-muted-foreground">
                        {provider}, {agent.organizationName}
                      </span>
                      {agent.providerConfirmed ? null : (
                        <span className="block text-muted-foreground">
                          {redirectHost} is not a known {provider} address, so {provider} will not
                          show as connected.
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
              <p className="text-sm text-muted-foreground">
                This replaces the agent’s current connection, if it has one.
              </p>
            </fieldset>
          ) : (
            <p className="text-sm">
              There is no agent you can connect.{' '}
              <Link href="/agents" className="font-medium text-primary underline">
                Register one
              </Link>
              , then start again from the app.
            </p>
          )}
          {agents.length > 0 ? <ScopeChoices offered={offeredScopes} requested={scopes} /> : null}
          <p role="alert" className="text-sm text-destructive empty:hidden">
            {state.error}
          </p>
          <div className="flex flex-wrap gap-3">
            {agents.length > 0 ? (
              <Button type="submit" name="decision" value="approve" disabled={pending}>
                Approve
              </Button>
            ) : null}
            <Button type="submit" name="decision" value="deny" variant="outline" disabled={pending}>
              Deny
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
