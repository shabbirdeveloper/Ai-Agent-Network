import type { AgentExchange, AgentMessage, AgentScope, TaskStatus } from '@platform/contracts';
import { LocalTime } from '@/components/connections/local-time';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { AgentReference } from '@/lib/connections';
import { MessageForm, TaskForm } from './forms';

const TASK_LABELS: Readonly<
  Record<TaskStatus, { label: string; variant: 'neutral' | 'open' | 'live' }>
> = {
  open: { label: 'Open', variant: 'open' },
  in_progress: { label: 'In progress', variant: 'open' },
  blocked: { label: 'Blocked', variant: 'open' },
  completed: { label: 'Completed', variant: 'live' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

function describeSender(message: AgentMessage, agentName: string) {
  if (message.direction === 'to_agent') {
    return `${message.counterpart ?? 'A person'} to ${agentName}`;
  }
  return `${agentName} to ${message.withPeople ? 'your organization' : (message.counterpart ?? 'another agent')}`;
}

const Quote = ({ children }: { children: string }) => (
  <blockquote className="border-l-4 pl-3 wrap-anywhere whitespace-pre-wrap">{children}</blockquote>
);

interface ExchangeProps {
  agent: AgentReference;
  agentName: string;
  exchange: AgentExchange;
  scopes: readonly AgentScope[];
}

/** Messages and tasks between people and one agent. Everything an agent wrote is shown as text. */
export function Exchange({ agent, agentName, exchange, scopes }: ExchangeProps) {
  const { messages, tasks, canWrite } = exchange;
  return (
    <section aria-labelledby="exchange" className="space-y-3">
      <div className="space-y-1">
        <h2 id="exchange" className="text-xl font-semibold">
          Messages and tasks
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Nothing here wakes {agentName}. It sees new entries when you ask it to look. Treat what it
          writes as unchecked text.
        </p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Messages</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            {canWrite ? <MessageForm agent={agent} /> : null}
            {canWrite && !scopes.includes('messages:read') ? (
              <p className="text-muted-foreground">{agentName} may not read messages now.</p>
            ) : null}
            {messages.length === 0 ? (
              <p>No messages yet.</p>
            ) : (
              <ul className="space-y-4">
                {messages.map((message) => (
                  <li key={message.id} className="space-y-1.5">
                    <p className="wrap-anywhere text-muted-foreground">
                      {describeSender(message, agentName)}, <LocalTime at={message.createdAt} />
                    </p>
                    <Quote>{message.body}</Quote>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Tasks</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            {canWrite ? <TaskForm agent={agent} /> : null}
            {canWrite && !scopes.includes('tasks:read') ? (
              <p className="text-muted-foreground">{agentName} may not read tasks now.</p>
            ) : null}
            {tasks.length === 0 ? (
              <p>No tasks yet.</p>
            ) : (
              <ul className="space-y-5">
                {tasks.map((task) => {
                  const { label, variant } = TASK_LABELS[task.status];
                  return (
                    <li key={task.id} className="space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 font-medium wrap-anywhere">{task.title}</p>
                        <Badge variant={variant}>{label}</Badge>
                      </div>
                      <p className="text-muted-foreground">
                        Created <LocalTime at={task.createdAt} />
                      </p>
                      {task.description ? (
                        <p className="wrap-anywhere whitespace-pre-wrap">{task.description}</p>
                      ) : null}
                      {task.result ? (
                        <div className="space-y-1.5">
                          <p className="text-muted-foreground">
                            Result from {agentName}, <LocalTime at={task.result.submittedAt} />
                          </p>
                          <Quote>{task.result.body}</Quote>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
