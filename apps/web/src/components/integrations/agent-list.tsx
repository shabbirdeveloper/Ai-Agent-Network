import type { AgentLink } from '@platform/contracts';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { StatusView } from './status-card';

interface AgentListProps {
  title: string;
  /** Address of the provider's page. */
  path: string;
  agents: { link: AgentLink; view: Pick<StatusView, 'label' | 'variant'> }[];
}

export function AgentList({ title, path, agents }: AgentListProps) {
  return (
    <section aria-labelledby="provider-agents" className="space-y-3">
      <h2 id="provider-agents" className="text-xl font-semibold">
        {title}
      </h2>
      <Card>
        <ul className="divide-y">
          {agents.map(({ link, view }) => (
            <li
              key={link.agentId}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-5 text-sm"
            >
              <div className="min-w-0">
                <Link
                  href={`${path}/${link.organizationId}/${link.agentId}`}
                  className="rounded-sm text-base font-medium wrap-anywhere text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {link.agentName}
                </Link>
                <p className="wrap-anywhere text-muted-foreground">{link.organizationName}</p>
              </div>
              <Badge variant={view.variant}>{view.label}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
