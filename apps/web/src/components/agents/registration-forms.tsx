'use client';

import { AGENT_PROVIDERS, PROVIDER_CATALOG } from '@platform/contracts';
import { useActionState } from 'react';
import { createOrganizationAction, registerAgentAction } from '@/app/(dashboard)/agents/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

const FormError = ({ message }: { message: string | null }) => (
  <p role="alert" className="text-sm text-destructive empty:hidden">
    {message}
  </p>
);

export function CreateOrganizationForm() {
  const [state, action, pending] = useActionState(createOrganizationAction, { error: null });
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="organization-name">Organization name</Label>
        <Input id="organization-name" name="name" maxLength={120} required />
      </div>
      <FormError message={state.error} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Creating…' : 'Create organization'}
      </Button>
    </form>
  );
}

interface RegisterAgentFormProps {
  organizations: { id: string; name: string }[];
}

export function RegisterAgentForm({ organizations }: RegisterAgentFormProps) {
  const [state, action, pending] = useActionState(registerAgentAction, { error: null });
  const [only] = organizations;
  return (
    <form action={action} className="space-y-4">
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
        <Label htmlFor="agent-provider">Agent</Label>
        <Select id="agent-provider" name="provider">
          {AGENT_PROVIDERS.map((id) => (
            <option key={id} value={id}>
              {PROVIDER_CATALOG[id].name}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="agent-name">Name</Label>
        <Input id="agent-name" name="displayName" maxLength={80} required />
      </div>
      <FormError message={state.error} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Registering…' : 'Register agent'}
      </Button>
    </form>
  );
}
