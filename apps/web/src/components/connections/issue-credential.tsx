'use client';

import { AGENT_SCOPES, MAX_CREDENTIAL_LIFETIME_DAYS } from '@platform/contracts';
import { useActionState, useState } from 'react';
import { issueCredentialAction } from '@/app/(dashboard)/connections/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { submitKeepingValues } from '@/lib/keep-form';
import { ScopeChoices } from './scope-choices';

interface IssueCredentialProps {
  organizationId: string;
  agentId: string;
}

const DEFAULT_LIFETIME_DAYS = 7;

function CredentialForm({
  organizationId,
  agentId,
  onDone,
}: IssueCredentialProps & { onDone: () => void }) {
  const [state, action, pending] = useActionState(issueCredentialAction, {
    error: null,
    token: null,
  });
  if (state.token) {
    return (
      <div role="status" className="space-y-3 text-sm">
        <p className="font-medium">Copy this credential now. It is not shown again.</p>
        <code className="block rounded-md bg-muted px-3 py-2 text-base wrap-anywhere select-all">
          {state.token}
        </code>
        <p className="text-muted-foreground">
          Only its fingerprint is saved. Anyone who has it can act as this agent until you revoke
          it.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          I have copied it
        </Button>
      </div>
    );
  }
  return (
    <form action={action} onSubmit={submitKeepingValues(action)} className="space-y-4">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="agentId" value={agentId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="credential-name">Name</Label>
          <Input id="credential-name" name="name" maxLength={80} required autoComplete="off" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="credential-days">Expires after (days)</Label>
          <Input
            id="credential-days"
            name="expiresInDays"
            type="number"
            min={1}
            max={MAX_CREDENTIAL_LIFETIME_DAYS}
            defaultValue={DEFAULT_LIFETIME_DAYS}
            required
          />
        </div>
      </div>
      <ScopeChoices offered={AGENT_SCOPES} />
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {state.error}
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? 'Creating…' : 'Create credential'}
      </Button>
    </form>
  );
}

/** Creates a fixed credential and shows it once. A new form follows when the person is done. */
export function IssueCredential(props: IssueCredentialProps) {
  const [round, setRound] = useState(0);
  return (
    <CredentialForm
      key={round}
      {...props}
      onDone={() => {
        setRound((current) => current + 1);
      }}
    />
  );
}
