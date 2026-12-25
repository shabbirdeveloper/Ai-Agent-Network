import {
  PROVIDER_CATALOG,
  REQUIRED_SCOPE,
  SCOPE_LABELS,
  type AgentLink,
} from '@platform/contracts';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { STATE_LABELS } from './labels';
import { LocalTime } from './local-time';

const permissions = (link: AgentLink) =>
  link.scopes.filter((scope) => scope !== REQUIRED_SCOPE).map((scope) => SCOPE_LABELS[scope]);

/** Every registered agent with the state that its recorded activity supports. */
export function AgentLinks({ links }: { links: AgentLink[] }) {
  return (
    <section aria-labelledby="agent-links" className="space-y-3">
      <h2 id="agent-links" className="text-xl font-semibold">
        Registered agents
      </h2>
      {links.length === 0 ? (
        <p className="text-sm">
          No agent is registered.{' '}
          <Link href="/agents" className="font-medium text-primary underline">
            Register one
          </Link>{' '}
          to connect it.
        </p>
      ) : (
        <Card>
          <ul className="divide-y">
            {links.map((link) => {
              const { label, variant, meaning } = STATE_LABELS[link.state];
              const granted = permissions(link);
              return (
                <li key={link.agentId} className="space-y-3 p-5 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                    <div className="min-w-0">
                      <p className="text-base font-medium wrap-anywhere">
                        <Link
                          href={`/connections/${link.organizationId}/${link.agentId}`}
                          className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {link.agentName}
                        </Link>
                      </p>
                      <p className="wrap-anywhere text-muted-foreground">
                        {PROVIDER_CATALOG[link.provider].name}, {link.organizationName}
                      </p>
                    </div>
                    <Badge variant={variant}>{label}</Badge>
                  </div>
                  <p>{meaning}</p>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="font-medium">Last successful tool call</dt>
                      <dd className="text-muted-foreground">
                        {link.lastSuccess ? (
                          <>
                            <code>{link.lastSuccess.tool}</code>,{' '}
                            <LocalTime at={link.lastSuccess.at} />
                          </>
                        ) : (
                          'None yet'
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium">Permissions</dt>
                      <dd className="text-muted-foreground">
                        {granted.length > 0 ? granted.join('; ') : 'None beyond signing in'}
                      </dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}
