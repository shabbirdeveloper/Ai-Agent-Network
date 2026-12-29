import { workItemSchema, type WorkItem } from '@platform/contracts';
import { render, screen } from '@testing-library/react';
import type * as Navigation from 'next/navigation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AllWorkPage from '@/app/(dashboard)/work/page';
import { WorkSection } from '@/components/work/work-section';

vi.mock('@/lib/session', () => ({
  requireSession: () => Promise.resolve({ state: 'signed_in', email: null, accessToken: 'token' }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof Navigation>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const ID = '00000000-0000-4000-8000-000000000001';
const item: WorkItem = {
  id: ID,
  kind: 'shared',
  organizationId: ID,
  agentId: ID,
  agentName: 'My Muse',
  provider: 'meta_muse',
  title: '<b>Logo</b>',
  details: 'Three drafts',
  link: 'https://example.com/logo',
  createdAt: '2026-12-29T08:00:00Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('work of the agents', () => {
  it('shows text as text and names where a link goes', () => {
    render(
      <WorkSection
        name="Muse"
        provider="meta_muse"
        work={{ ok: true, value: { work: [item], nextBefore: null } }}
      />,
    );
    expect(screen.getByText('<b>Logo</b>')).toBeInTheDocument();
    const link = screen.getByText(/Open on example.com/);
    expect(link).toHaveAttribute('href', item.link);
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('drops a link that breaks the rules', () => {
    expect(workItemSchema.parse({ ...item, link: 'javascript:alert(1)' }).link).toBeNull();
    expect(workItemSchema.parse({ ...item, link: 'https://a@evil.example' }).link).toBeNull();
  });

  it('tells no work from work that could not be loaded', () => {
    const { rerender } = render(
      <WorkSection
        name="Muse"
        provider="meta_muse"
        work={{ ok: true, value: { work: [], nextBefore: null } }}
      />,
    );
    expect(screen.getByText(/Nothing yet/)).toBeVisible();
    rerender(<WorkSection name="Muse" provider="meta_muse" work={{ ok: false }} />);
    expect(screen.getByText(/could not be loaded/)).toBeVisible();
  });

  it('filters by provider, links to older work and ignores a bad address', async () => {
    const fetched = vi.fn<(url: string) => Promise<Response>>(() =>
      Promise.resolve(Response.json({ work: [item], nextBefore: ID })),
    );
    vi.stubGlobal('fetch', fetched);
    render(await AllWorkPage({ searchParams: Promise.resolve({ provider: 'meta_muse' }) }));
    expect(fetched.mock.calls[0]?.[0]).toMatch(/\/v1\/work\?provider=meta_muse$/);
    expect(screen.getByRole('link', { name: 'Muse AI' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Older work' })).toHaveAttribute(
      'href',
      `/work?provider=meta_muse&before=${ID}`,
    );
    await AllWorkPage({ searchParams: Promise.resolve({ provider: 'nobody' }) });
    expect(fetched.mock.calls[1]?.[0]).toMatch(/\/v1\/work$/);
  });
});
