import type { CreateOrganizationInput, Organization, OrganizationRole } from '@platform/contracts';
import type { Queryable } from './database.js';

interface OrganizationRow {
  id: string;
  name: string;
  slug: string;
  role: OrganizationRole;
  created_at: Date;
}

const toOrganization = (row: OrganizationRow): Organization => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  role: row.role,
  createdAt: row.created_at.toISOString(),
});

export async function listOrganizations(tx: Queryable, userId: string): Promise<Organization[]> {
  const { rows } = await tx.query<OrganizationRow>(
    `select o.id, o.name, o.slug, m.role, o.created_at
     from public.organizations o
     join public.organization_members m on m.organization_id = o.id and m.user_id = $1
     order by o.created_at, o.id
     limit 100`,
    [userId],
  );
  return rows.map(toOrganization);
}

export async function createOrganization(
  tx: Queryable,
  input: CreateOrganizationInput,
): Promise<Organization> {
  const { rows } = await tx.query<Omit<OrganizationRow, 'role'>>(
    'select id, name, slug, created_at from private.create_organization($1, $2)',
    [input.name, input.slug],
  );
  const [row] = rows;
  if (!row) throw new Error('create_organization returned no row');
  return toOrganization({ ...row, role: 'owner' });
}
