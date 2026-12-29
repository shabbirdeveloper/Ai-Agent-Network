import type { WorkItem, WorkPage, WorkQuery } from '@platform/contracts';
import type { Queryable } from './database.js';

/**
 * Finished work in the current user's organizations, newest first: what agents shared themselves
 * together with the results of their tasks.
 */
export async function listWork(
  tx: Queryable,
  { provider, agentId, before }: WorkQuery,
  limit = 20,
): Promise<WorkPage> {
  const { rows } = await tx.query<{
    id: string;
    kind: WorkItem['kind'];
    organization_id: string;
    agent_id: string | null;
    agent_name: string | null;
    provider: WorkItem['provider'];
    title: string;
    details: string;
    link: string | null;
    created_at: Date;
  }>(
    `with work as (
       select id, 'shared' as kind, organization_id, agent_id, title, details, link, created_at
       from public.agent_work
       union all
       select r.id, 'task', r.organization_id, r.agent_id, t.title, r.body, null, r.created_at
       from public.task_results r
       join public.tasks t on t.id = r.task_id and t.organization_id = r.organization_id
     )
     select w.*, a.display_name as agent_name, a.provider
     from work w
     left join public.agents a on a.id = w.agent_id and a.organization_id = w.organization_id
     where ($1::text is null or a.provider::text = $1)
       and ($2::uuid is null or w.agent_id = $2)
       and ($3::uuid is null or (w.created_at, w.id) < (
         select b.created_at, b.id from work b where b.id = $3))
     order by w.created_at desc, w.id desc
     limit $4`,
    [provider ?? null, agentId ?? null, before ?? null, limit + 1],
  );
  const page = rows.slice(0, limit);
  return {
    work: page.map((row) => ({
      id: row.id,
      kind: row.kind,
      organizationId: row.organization_id,
      agentId: row.agent_id,
      agentName: row.agent_name,
      provider: row.provider,
      title: row.title,
      details: row.details,
      link: row.link,
      createdAt: row.created_at.toISOString(),
    })),
    nextBefore: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}
