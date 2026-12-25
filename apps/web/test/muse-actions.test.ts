import { afterEach, expect, it, vi } from 'vitest';
import { registerMuseAction } from '@/app/(dashboard)/integrations/muse/actions';
import { registerMuse } from '@/lib/muse';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/session', () => ({
  requireSession: () => Promise.resolve({ state: 'signed_in', email: null, accessToken: 'token' }),
}));
vi.mock('@/lib/muse', () => ({ registerMuse: vi.fn() }));

const ID = '00000000-0000-4000-8000-000000000001';

afterEach(() => {
  vi.clearAllMocks();
});

it('registers from a form that was sent before the page’s script ran', async () => {
  vi.mocked(registerMuse).mockResolvedValue({ organizationId: ID, agentId: ID });
  const form = new FormData();
  form.set('$ACTION_REF_1', '');
  form.set('organizationId', ID);
  form.set('displayName', 'My Muse');
  await registerMuseAction({ error: null }, form);
  expect(registerMuse).toHaveBeenCalledWith('token', ID, 'My Muse');
});
