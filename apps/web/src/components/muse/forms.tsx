'use client';

import { MUSE_ALWAYS, MUSE_CHOICES } from '@platform/muse';
import { useActionState, useState } from 'react';
import { issueMuseCredentialAction } from '@/app/(dashboard)/integrations/muse/actions';
import { ScopeChoices } from '@/components/connections/scope-choices';
import { CopyBlock } from '@/components/integrations/copy-block';
import { AgentFields, FormError } from '@/components/integrations/forms';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AgentReference } from '@/lib/connections';
import { submitKeepingValues } from '@/lib/keep-form';

const DEFAULT_LIFETIME_DAYS = 30;

interface CredentialFormProps {
  agent: AgentReference;
  /** Keep the permissions of the current token instead of choosing them again. */
  keepPermissions: boolean;
}

function CredentialRound({
  agent,
  keepPermissions,
  onDone,
}: CredentialFormProps & { onDone: () => void }) {
  const [state, action, pending] = useActionState(issueMuseCredentialAction, {
    error: null,
    token: null,
  });
  if (state.token) {
    return (
      <div role="status" className="space-y-3 text-sm">
        <p className="font-medium">
          Copy this token now. It is not shown again, and earlier tokens no longer work.
        </p>
        <CopyBlock label="access token" text={state.token} />
        <p className="text-muted-foreground">
          Enter it only in Muse’s secure credential prompt, never in the chat. Anyone who has it can
          act as this agent until you revoke it.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          I have saved it in Muse
        </Button>
      </div>
    );
  }
  const id = keepPermissions ? 'replace-days' : 'token-days';
  return (
    <form action={action} onSubmit={submitKeepingValues(action)} className="space-y-4">
      <AgentFields {...agent} />
      {keepPermissions ? (
        <input type="hidden" name="keepPermissions" value="yes" />
      ) : (
        <ScopeChoices offered={MUSE_CHOICES} always={MUSE_ALWAYS} />
      )}
      <div className="max-w-48 space-y-1.5">
        <Label htmlFor={id}>Expires after (days)</Label>
        <Input
          id={id}
          name="expiresInDays"
          type="number"
          min={1}
          max={90}
          defaultValue={DEFAULT_LIFETIME_DAYS}
          required
        />
      </div>
      <FormError message={state.error} />
      <Button type="submit" variant={keepPermissions ? 'outline' : 'default'} disabled={pending}>
        {pending ? 'Creating…' : keepPermissions ? 'Replace token' : 'Create access token'}
      </Button>
    </form>
  );
}

/** Creates an access token and shows it once. */
export function CredentialForm(props: CredentialFormProps) {
  const [round, setRound] = useState(0);
  return (
    <CredentialRound
      key={round}
      {...props}
      onDone={() => {
        setRound((current) => current + 1);
      }}
    />
  );
}
