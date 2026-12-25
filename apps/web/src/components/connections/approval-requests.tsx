import type { ApprovalRequest } from '@platform/contracts';
import { Card } from '@/components/ui/card';
import { ApprovalDecision } from './approval-decision';
import { LocalTime } from './local-time';

const STATUS: Record<Exclude<ApprovalRequest['status'], 'pending'>, string> = {
  approved: 'Approved',
  denied: 'Denied',
  expired: 'Expired without an answer',
};

/** What agents ask a person to approve. The text is the agent's own and is shown as plain text. */
export function ApprovalRequests({ requests }: { requests: ApprovalRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <section aria-labelledby="approval-requests" className="space-y-3">
      <div className="space-y-1">
        <h2 id="approval-requests" className="text-xl font-semibold">
          Approval requests
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Agents wrote these texts, so check them before you answer. Your answer is recorded and the
          agent can read it. It gives the agent no new permission.
        </p>
      </div>
      <Card>
        <ul className="divide-y">
          {requests.map((request) => (
            <li
              key={request.id}
              className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-5 text-sm"
            >
              <div className="min-w-0 flex-1 basis-64 space-y-1">
                <p className="text-base font-medium wrap-anywhere">{request.title}</p>
                {request.details ? (
                  <p className="wrap-anywhere whitespace-pre-line">{request.details}</p>
                ) : null}
                <p className="wrap-anywhere text-muted-foreground">
                  Asked by {request.agentName}, <LocalTime at={request.createdAt} />
                </p>
              </div>
              {request.status !== 'pending' ? (
                <p className="text-muted-foreground">{STATUS[request.status]}</p>
              ) : request.canDecide ? (
                <ApprovalDecision
                  organizationId={request.organizationId}
                  requestId={request.id}
                  title={request.title}
                />
              ) : (
                <p className="text-muted-foreground">Waiting for an owner or admin</p>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
