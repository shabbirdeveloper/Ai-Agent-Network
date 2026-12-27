import type {
  AgentExchange,
  AgentMessage,
  AgentTask,
  CreateTaskInput,
  PostMessageInput,
} from '@platform/contracts';
import type { CredentialOwner } from './credentials.js';
import type { Queryable } from './database.js';

const PAGE = 50;

async function listMessages(tx: Queryable, owner: CredentialOwner): Promise<AgentMessage[]> {
  const { rows } = await tx.query<{
    id: string;
    from_agent: boolean;
    with_people: boolean;
    counterpart: string | null;
    body: string;
    created_at: Date;
  }>(
    `select m.id, m.sender_agent_id is not distinct from $2 as from_agent, m.body, m.created_at,
            case when m.sender_agent_id = $2 then m.recipient_agent_id is null
                 else m.sender_type = 'user' end as with_people,
            case when m.sender_agent_id = $2 then recipient.display_name
                 else coalesce(sender.display_name, person.display_name) end as counterpart
     from public.messages m
     left join public.agents sender on sender.id = m.sender_agent_id
     left join public.agents recipient on recipient.id = m.recipient_agent_id
     left join public.users person on person.id = m.sender_user_id
     where m.organization_id = $1 and (m.sender_agent_id = $2 or m.recipient_agent_id = $2)
     order by m.created_at desc, m.id desc limit $3`,
    [owner.organizationId, owner.agentId, PAGE],
  );
  return rows.map((row) => ({
    id: row.id,
    direction: row.from_agent ? 'from_agent' : 'to_agent',
    counterpart: row.counterpart,
    withPeople: row.with_people,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  }));
}

async function listTasks(tx: Queryable, owner: CredentialOwner): Promise<AgentTask[]> {
  const { rows } = await tx.query<{
    id: string;
    title: string;
    description: string | null;
    status: AgentTask['status'];
    created_at: Date;
    updated_at: Date;
    result: string | null;
    submitted_at: Date | null;
  }>(
    `select t.id, t.title, t.description, t.status, t.created_at, t.updated_at,
            r.body as result, r.created_at as submitted_at
     from public.tasks t
     left join public.task_results r on r.task_id = t.id and r.organization_id = t.organization_id
     where t.organization_id = $1 and t.assigned_agent_id = $2
     order by t.created_at desc, t.id desc limit $3`,
    [owner.organizationId, owner.agentId, PAGE],
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    result:
      row.result !== null && row.submitted_at
        ? { body: row.result, submittedAt: row.submitted_at.toISOString() }
        : null,
  }));
}

/** The latest messages and tasks of one agent. Null when the caller cannot see the agent. */
export async function loadExchange(
  tx: Queryable,
  owner: CredentialOwner,
): Promise<AgentExchange | null> {
  const { rows } = await tx.query<{ can_write: boolean }>(
    `select private.has_role($1, array['owner', 'admin', 'member']::public.organization_role[])
       as can_write
     from public.agents where organization_id = $1 and id = $2`,
    [owner.organizationId, owner.agentId],
  );
  const [agent] = rows;
  if (!agent) return null;
  return {
    canWrite: agent.can_write,
    messages: await listMessages(tx, owner),
    tasks: await listTasks(tx, owner),
  };
}

/** Leaves a message for an agent to read. False when there is no such active agent. */
export async function postMessage(
  tx: Queryable,
  owner: CredentialOwner,
  userId: string,
  { body }: PostMessageInput,
): Promise<boolean> {
  const { rows } = await tx.query(
    `insert into public.messages
       (organization_id, sender_type, sender_user_id, recipient_agent_id, body)
     select a.organization_id, 'user', $3, a.id, $4 from public.agents a
     where a.organization_id = $1 and a.id = $2 and a.status = 'active'
     returning id`,
    [owner.organizationId, owner.agentId, userId, body],
  );
  return rows.length > 0;
}

/** Creates a task for an agent. False when there is no such active agent. */
export async function createTask(
  tx: Queryable,
  owner: CredentialOwner,
  userId: string,
  { title, description }: CreateTaskInput,
): Promise<boolean> {
  const { rows } = await tx.query(
    `insert into public.tasks (organization_id, title, description, assigned_agent_id, created_by)
     select a.organization_id, $4, $5, a.id, $3 from public.agents a
     where a.organization_id = $1 and a.id = $2 and a.status = 'active'
     returning id`,
    [owner.organizationId, owner.agentId, userId, title, description],
  );
  return rows.length > 0;
}
