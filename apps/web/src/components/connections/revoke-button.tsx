'use client';

import { useActionState } from 'react';
import { revokeAccessAction } from '@/app/(dashboard)/connections/actions';
import { Button } from '@/components/ui/button';

interface RevokeButtonProps {
  organizationId: string;
  agentId: string;
  kind: 'credentials' | 'grants';
  id: string;
  name: string;
}

export function RevokeButton({ name, ...fields }: RevokeButtonProps) {
  const [state, action, pending] = useActionState(revokeAccessAction, { error: null });
  return (
    <form action={action}>
      {Object.entries(fields).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pending}
        aria-label={`Revoke ${name}`}
      >
        {pending ? 'Revoking…' : 'Revoke'}
      </Button>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {state.error}
      </p>
    </form>
  );
}
