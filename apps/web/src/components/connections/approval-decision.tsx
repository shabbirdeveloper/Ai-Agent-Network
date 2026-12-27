'use client';

import { useActionState } from 'react';
import { decideApprovalAction } from '@/app/(dashboard)/connections/actions';
import { Button } from '@/components/ui/button';

interface ApprovalDecisionProps {
  organizationId: string;
  requestId: string;
  title: string;
}

export function ApprovalDecision({ organizationId, requestId, title }: ApprovalDecisionProps) {
  const [state, action, pending] = useActionState(decideApprovalAction, { error: null });
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="requestId" value={requestId} />
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          name="decision"
          value="approve"
          size="sm"
          disabled={pending}
          aria-label={`Approve: ${title}`}
        >
          Approve
        </Button>
        <Button
          type="submit"
          name="decision"
          value="deny"
          size="sm"
          variant="outline"
          disabled={pending}
          aria-label={`Deny: ${title}`}
        >
          Deny
        </Button>
      </div>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {state.error}
      </p>
    </form>
  );
}
