'use client';

import { useActionState } from 'react';
import { disconnectAgentAction } from '@/app/(dashboard)/agents/actions';
import { Button } from '@/components/ui/button';

interface DisconnectButtonProps {
  organizationId: string;
  agentId: string;
  agentName: string;
}

export function DisconnectButton({ organizationId, agentId, agentName }: DisconnectButtonProps) {
  const [state, action, pending] = useActionState(disconnectAgentAction, { error: null });
  return (
    <form action={action}>
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="agentId" value={agentId} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pending}
        aria-label={`Disconnect ${agentName}`}
      >
        {pending ? 'Disconnecting…' : 'Disconnect'}
      </Button>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {state.error}
      </p>
    </form>
  );
}
