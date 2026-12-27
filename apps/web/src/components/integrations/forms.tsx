'use client';

import type { AgentProvider } from '@platform/contracts';
import { useActionState, useState, type ReactNode } from 'react';
import {
  createTaskAction,
  disconnectAgentAction,
  postMessageAction,
  registerAgentAction,
  renameAgentAction,
} from '@/app/(dashboard)/integrations/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { FormState } from '@/lib/attempt';
import type { AgentReference } from '@/lib/connections';
import { submitKeepingValues } from '@/lib/keep-form';

export const FormError = ({ message }: { message: string | null }) => (
  <p role="alert" className="text-sm text-destructive empty:hidden">
    {message}
  </p>
);

export const AgentFields = ({ organizationId, agentId }: AgentReference) => (
  <>
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="agentId" value={agentId} />
  </>
);

interface RegisterFormProps {
  provider: AgentProvider;
  defaultName: string;
  organizations: { id: string; name: string }[];
}

export function RegisterForm({ provider, defaultName, organizations }: RegisterFormProps) {
  const [state, action, pending] = useActionState(registerAgentAction, { error: null });
  const [only] = organizations;
  return (
    <form action={action} onSubmit={submitKeepingValues(action)} className="space-y-4">
      <input type="hidden" name="provider" value={provider} />
      {organizations.length > 1 ? (
        <div className="space-y-1.5">
          <Label htmlFor="agent-organization">Organization</Label>
          <Select id="agent-organization" name="organizationId">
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
        <Label htmlFor="new-agent-name">Name</Label>
        <Input
          id="new-agent-name"
          name="displayName"
          maxLength={80}
          defaultValue={defaultName}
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
  const [state, action, pending] = useActionState(renameAgentAction, { error: null });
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

export function DisconnectForm({ agent, name }: { agent: AgentReference; name: string }) {
  const [state, action, pending] = useActionState(disconnectAgentAction, { error: null });
  return (
    <form action={action} className="space-y-2">
      <AgentFields {...agent} />
      <Button
        type="submit"
        variant="outline"
        className="h-auto min-h-10 max-w-full shrink py-2 wrap-anywhere whitespace-normal text-destructive"
        disabled={pending}
      >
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
