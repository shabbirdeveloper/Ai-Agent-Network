import { redirect } from 'next/navigation';
import { afterEach, expect, it, vi } from 'vitest';
import { registerAgentAction } from '@/app/(dashboard)/integrations/actions';
import { registerProviderAgent } from '@/lib/integrations';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/session', () => ({
  requireSession: () => Promise.resolve({ state: 'signed_in', email: null, accessToken: 'token' }),
}));
vi.mock('@/lib/integrations', () => ({ registerProviderAgent: vi.fn() }));

const ID = '00000000-0000-4000-8000-000000000001';

const submit = (provider: string) => {
  const form = new FormData();
  form.set('$ACTION_REF_1', '');
  form.set('provider', provider);
  form.set('organizationId', ID);
  form.set('displayName', 'My agent');
  return registerAgentAction({ error: null }, form);
};

afterEach(() => {
  vi.clearAllMocks();
});

it.each([
  ['meta_muse', 'muse'],
  ['anthropic_claude_duet', 'claude'],
  ['openai_chatgpt_dots', 'chatgpt'],
])(
  'registers %s from a form that was sent before the page’s script ran',
  async (provider, page) => {
    vi.mocked(registerProviderAgent).mockResolvedValue({ organizationId: ID, agentId: ID });
    await submit(provider);
    expect(registerProviderAgent).toHaveBeenCalledWith('token', provider, ID, 'My agent');
    expect(redirect).toHaveBeenCalledWith(`/integrations/${page}/${ID}/${ID}`);
  },
);

it('refuses an unknown provider', async () => {
  expect((await submit('someone_else')).error).toBeTruthy();
  expect(registerProviderAgent).not.toHaveBeenCalled();
});
