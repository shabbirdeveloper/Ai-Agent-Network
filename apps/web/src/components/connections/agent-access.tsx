import {
  REQUIRED_SCOPE,
  SCOPE_LABELS,
  type AgentCredentialSummary,
  type AgentGrant,
  type AgentScope,
} from '@platform/contracts';
import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AgentReference } from '@/lib/connections';
import { IssueCredential } from './issue-credential';
import { LocalTime } from './local-time';
import { RevokeButton } from './revoke-button';

const describeScopes = (scopes: readonly AgentScope[]) =>
  scopes
    .filter((scope) => scope !== REQUIRED_SCOPE)
    .map((scope) => SCOPE_LABELS[scope])
    .join('; ') || 'Nothing beyond signing in';

interface AccessRowProps {
  title: ReactNode;
  scopes: readonly AgentScope[];
  lastUsedAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  now: Date;
  revoke: ReactNode;
}

function AccessRow({
  title,
  scopes,
  lastUsedAt,
  expiresAt,
  revokedAt,
  now,
  revoke,
}: AccessRowProps) {
  const expired = new Date(expiresAt) <= now;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4 text-sm">
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="font-medium wrap-anywhere">{title}</p>
        <p className="text-muted-foreground">{describeScopes(scopes)}</p>
        <p className="text-muted-foreground">
          {lastUsedAt ? (
            <>
              Last used <LocalTime at={lastUsedAt} />
            </>
          ) : (
            'Never used'
          )}
          .{' '}
          {revokedAt ? (
            <>
              Revoked <LocalTime at={revokedAt} />
            </>
          ) : (
            <>
              {expired ? 'Expired' : 'Expires'} <LocalTime at={expiresAt} />
            </>
          )}
          .
        </p>
      </div>
      {revokedAt || expired ? null : revoke}
    </li>
  );
}

interface AgentAccessProps {
  agent: AgentReference;
  grants: AgentGrant[];
  credentials: AgentCredentialSummary[];
  now: Date;
}

/** Both ways in: OAuth connections that a person approved, and fixed credentials. */
export function AgentAccessSection({ agent, grants, credentials, now }: AgentAccessProps) {
  const { organizationId, agentId } = agent;
  return (
    <section aria-labelledby="agent-access" className="space-y-3">
      <h2 id="agent-access" className="text-xl font-semibold">
        Access
      </h2>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Connected apps</CardTitle>
            <CardDescription>
              Signed in with OAuth. Connect the app again to change its permissions.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {grants.length === 0 ? (
            <p className="text-sm">No app has been connected.</p>
          ) : (
            <ul className="divide-y">
              {grants.map((grant) => (
                <AccessRow
                  key={grant.id}
                  {...grant}
                  now={now}
                  title={`${grant.clientName} (${grant.redirectHost})`}
                  revoke={
                    <RevokeButton
                      organizationId={organizationId}
                      agentId={agentId}
                      kind="grants"
                      id={grant.id}
                      name={grant.clientName}
                    />
                  }
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Fixed credentials</CardTitle>
            <CardDescription>
              For local testing, or a client that can send its own authorization header. Use OAuth
              wherever the agent supports it.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {credentials.length === 0 ? (
            <p className="text-sm">No credential has been created.</p>
          ) : (
            <ul className="divide-y">
              {credentials.map((credential) => (
                <AccessRow
                  key={credential.id}
                  {...credential}
                  now={now}
                  title={credential.name}
                  revoke={
                    <RevokeButton
                      organizationId={organizationId}
                      agentId={agentId}
                      kind="credentials"
                      id={credential.id}
                      name={credential.name}
                    />
                  }
                />
              ))}
            </ul>
          )}
          <details className="group rounded-md border p-4">
            <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              Create a credential
            </summary>
            <div className="pt-4">
              <IssueCredential organizationId={organizationId} agentId={agentId} />
            </div>
          </details>
        </CardContent>
      </Card>
    </section>
  );
}
