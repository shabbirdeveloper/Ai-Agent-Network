'use client';

import { MUSE_ALWAYS, MUSE_CHOICES } from '@platform/muse';
import { useActionState, useState, type ReactNode } from 'react';
import {
  createTaskAction,
  disconnectMuseAction,
  issueMuseCredentialAction,
  postMessageAction,
  registerMuseAction,
  renameMuseAction,
  type FormState,
} from '@/app/(dashboard)/integrations/muse/actions';
import { ScopeChoices } from '@/components/connections/scope-choices';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { AgentReference } from '@/lib/connections';
import { submitKeepingValues } from '@/lib/keep-form';
import { CopyBlock } from './copy-block';

const DEFAULT_LIFETIME_DAYS = 30;

const FormError = ({ message }: { message: string | null }) => (
  <p role="alert" className="text-sm text-destructive empty:hidden">
    {message}
  </p>
);

const AgentFields = ({ organizationId, agentId }: AgentReference) => (
  <>
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="agentId" value={agentId} />
  </>
);

export function RegisterMuseForm({
  organizations,
}: {
  organizations: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(registerMuseAction, { error: null });
  const [only] = organizations;
  return (
    <form action={action} onSubmit={submitKeepingValues(action)} className="space-y-4">
      {organizations.length > 1 ? (
        <div className="space-y-1.5">
          <Label htmlFor="muse-organization">Organization</Label>
          <Select id="muse-organization" name="organizationId">
            {organizations.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      ) : (
        <input type="hidden" name="organizationId" value={only?.id} />
      )}
      <div className="space-y-1.5">
        <Label htmlFor="muse-name">Name</Label>
        <Input
          id="muse-name"
          name="displayName"
          maxLength={80}
          defaultValue="My Muse"
          required
          autoComplete="off"
        />
      </div>
      <FormError message={state.error} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Registering…' : 'Connect agent'}
      </Button>
    </form>
  );
}

export function RenameForm({ agent, name }: { agent: AgentReference; name: string }) {
  const [state, action, pending] = useActionState(renameMuseAction, { error: null });
  return (
    <form action={action} onSubmit={submitKeepingValues(action)} className="space-y-2">
      <AgentFields {...agent} />
      <Label htmlFor="agent-name">Agent name</Label>
      <div className="flex gap-2">
        <Input
          id="agent-name"
          name="displayName"
          maxLength={80}
          defaultValue={name}
          required
          autoComplete="off"
        />
        <Button type="submit" variant="outline" className="h-11" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <FormError message={state.error} />
    </form>
  );
}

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

export function DisconnectForm({ agent, name }: { agent: AgentReference; name: string }) {
  const [state, action, pending] = useActionState(disconnectMuseAction, { error: null });
  return (
    <form action={action} className="space-y-2">
      <AgentFields {...agent} />
      <Button type="submit" variant="outline" className="text-destructive" disabled={pending}>
        {pending ? 'Disconnecting…' : `Disconnect ${name} and revoke its access`}
      </Button>
      <FormError message={state.error} />
    </form>
  );
}

interface WriteFormProps {
  action: (previous: FormState, form: FormData) => Promise<FormState>;
  agent: AgentReference;
  submit: string;
  children: ReactNode;
}

function WriteForm({ action: send, agent, submit, children }: WriteFormProps) {
  // The fields are cleared only after the server has accepted them.
  const [round, setRound] = useState(0);
  const [state, action, pending] = useActionState(
    async (previous: FormState, form: FormData) => {
      const next = await send(previous, form);
      if (next.error === null) setRound((current) => current + 1);
      return next;
    },
    { error: null },
  );
  return (
    <form key={round} action={action} onSubmit={submitKeepingValues(action)} className="space-y-3">
      <AgentFields {...agent} />
      {children}
      <FormError message={state.error} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Sending…' : submit}
      </Button>
    </form>
  );
}

export const MessageForm = ({ agent }: { agent: AgentReference }) => (
  <WriteForm action={postMessageAction} agent={agent} submit="Leave message">
    <div className="space-y-1.5">
      <Label htmlFor="message-body">Message</Label>
      <Textarea id="message-body" name="body" maxLength={8_000} rows={3} required />
    </div>
  </WriteForm>
);

export const TaskForm = ({ agent }: { agent: AgentReference }) => (
  <WriteForm action={createTaskAction} agent={agent} submit="Create task">
    <div className="space-y-1.5">
      <Label htmlFor="task-title">Title</Label>
      <Input id="task-title" name="title" maxLength={200} required autoComplete="off" />
    </div>
    <div className="space-y-1.5">
      <Label htmlFor="task-description">Details (optional)</Label>
      <Textarea id="task-description" name="description" maxLength={8_000} rows={3} />
    </div>
  </WriteForm>
);
