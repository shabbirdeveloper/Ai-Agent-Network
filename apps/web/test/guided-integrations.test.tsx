import type { AgentConnection, AgentGrant, AgentLink } from '@platform/contracts';
import { CHATGPT_GUIDE } from '@platform/chatgpt';
import { CLAUDE_GUIDE } from '@platform/claude';
import type { IntegrationGuide } from '@platform/integration';
import { render, screen, within } from '@testing-library/react';
import type * as Navigation from 'next/navigation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import IntegrationAgentPage from '@/app/(dashboard)/integrations/[integration]/[organizationId]/[agentId]/page';
import IntegrationPage from '@/app/(dashboard)/integrations/[integration]/page';
import { guidedStatus } from '@/components/integrations/guided-status';
import { SignInWizard } from '@/components/integrations/sign-in-wizard';
import { StatusCard } from '@/components/integrations/status-card';
import { findGuide } from '@/lib/integration-guides';

vi.mock('@/lib/session', () => ({
  requireSession: () => Promise.resolve({ state: 'signed_in', email: null, accessToken: 'token' }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof Navigation>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const ID = '00000000-0000-4000-8000-000000000001';
const AT = '2026-12-27T08:38:23Z';

const link: AgentLink = {
  agentId: ID,
  agentName: 'Web Developer',
  provider: 'anthropic_claude_duet',
  organizationId: ID,
  organizationName: 'Acme',
  canManage: true,
  state: 'recently_active',
  scopes: ['mcp:connect', 'mcp:ping'],
  verifiedAt: AT,
  pingVerifiedAt: AT,
  clientName: 'Claude',
  lastSuccess: { tool: 'ping', at: AT },
  lastFailure: null,
  reportedStatus: null,
};
const connection: AgentConnection = {
  agentId: ID,
  agentName: link.agentName,
  organizationId: ID,
  organizationName: 'Acme',
  canManage: true,
  provider: link.provider,
  status: 'connected',
  verifiedAt: AT,
  clientName: 'Claude',
  providerConfirmed: true,
};
const grant: AgentGrant = {
  id: ID,
  agentId: ID,
  clientName: 'Claude',
  redirectHost: 'claude.ai',
  providerConfirmed: true,
  activatedAt: AT,
  scopes: ['mcp:connect', 'mcp:ping'],
  expiresAt: '2099-01-01T00:00:00Z',
  lastUsedAt: AT,
  revokedAt: null,
};

const answer = (answers: Record<string, unknown>) =>
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = Object.keys(answers).find((end) => url.endsWith(end));
      return Promise.resolve(
        path ? Response.json(answers[path]) : new Response(null, { status: 500 }),
      );
    }),
  );
const answers = {
  '/agent-links': {
    links: [link, { ...link, agentName: 'My Muse', provider: 'meta_muse' }],
  },
  '/connections': { connections: [connection] },
  '/organizations': {
    organizations: [{ id: ID, name: 'Acme', slug: 'acme', role: 'owner', createdAt: AT }],
  },
  '/exchange': { canWrite: true, messages: [], tasks: [] },
  '/connection-steps': { steps: [] },
  '/credentials': { credentials: [] },
  '/grants': { grants: [grant] },
  '/security-events': { events: [] },
  '/activity': { activity: [], nextBefore: null },
};

class QuietEventSource {
  addEventListener = vi.fn();
  close = vi.fn();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('has a page for Claude and ChatGPT, and for nothing else', () => {
  expect(findGuide('claude')).toBe(CLAUDE_GUIDE);
  expect(findGuide('chatgpt')).toBe(CHATGPT_GUIDE);
  expect(findGuide('muse')).toBeUndefined();
  expect(findGuide('other')).toBeUndefined();
});

describe('status', () => {
  const show = (patch: Partial<AgentLink>, signedIn?: AgentConnection) => {
    const shown = { ...link, ...patch };
    render(<StatusCard link={shown} view={guidedStatus(CLAUDE_GUIDE, shown, signedIn)} />);
  };

  it('is live when the provider itself signed in and pinged', () => {
    show({}, connection);
    expect(screen.getByText('Recently active')).toBeVisible();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('waits for the ping after a sign-in', () => {
    show({ pingVerifiedAt: null }, connection);
    expect(screen.getByText('Pending verification')).toBeVisible();
    expect(screen.getByText(/Ask it to run the ping tool/)).toBeVisible();
  });

  it.each([
    ['another app', {}, { ...connection, providerConfirmed: false }, 'Other app signed in'],
    ['an access token', {}, undefined, 'Verified by token'],
    ['a test client', { clientName: 'mock-mcp-client' }, connection, 'Simulated: recently active'],
  ])('never shows %s as the provider', (_who, patch, signedIn, label) => {
    show(patch, signedIn);
    expect(screen.getByText(label)).toBeVisible();
    expect(screen.queryByText('Recently active')).toBeNull();
    expect(screen.getByRole('note')).toBeVisible();
  });
});

describe('wizard', () => {
  const show = (
    guide: IntegrationGuide,
    patch: { grants?: AgentGrant[]; verified?: boolean; endpoint?: string } = {},
  ) =>
    render(
      <SignInWizard
        guide={guide}
        link={link}
        verified={false}
        endpoint="https://mcp.example.com/mcp"
        grants={[]}
        steps={[]}
        now={new Date(AT)}
        {...patch}
      />,
    );
  const current = () =>
    document.querySelector('[aria-current="step"] > details > summary')?.textContent;

  it.each([
    [CLAUDE_GUIDE, 'claude.ai'],
    [CHATGPT_GUIDE, 'chatgpt.com'],
  ])('starts at the address and names the host to expect', (guide, host) => {
    show(guide);
    expect(current()).toContain('2. Copy the server address');
    expect(screen.getAllByText('Done')).toHaveLength(1);
    expect(screen.getByText(host)).toBeInTheDocument();
  });

  it('waits for the ping after the provider signed in', () => {
    show(CLAUDE_GUIDE, { grants: [grant] });
    expect(current()).toContain('5. Ask Claude to run ping');
  });

  it('makes no progress when another app signs in', () => {
    show(CLAUDE_GUIDE, { grants: [{ ...grant, providerConfirmed: false }] });
    expect(current()).toContain('2. Copy the server address');
    expect(screen.getByText(/Ping completed:/)).toHaveTextContent('waiting');
  });

  it('is finished when verified', () => {
    show(CLAUDE_GUIDE, { grants: [grant], verified: true });
    expect(current()).toBeUndefined();
    expect(screen.getAllByText('Done')).toHaveLength(6);
  });

  it('says so when the address is not public', () => {
    show(CHATGPT_GUIDE, { endpoint: 'http://localhost:4100/mcp' });
    expect(screen.getByRole('note')).toHaveTextContent('ChatGPT cannot connect to this address');
  });
});

describe('pages', () => {
  const params = (integration: string) => Promise.resolve({ integration });

  it('list only the agents of their provider', async () => {
    answer(answers);
    render(await IntegrationPage({ params: params('claude') }));
    const list = screen.getByRole('region', { name: 'Your Claude agents' });
    expect(within(list).getByRole('link', { name: 'Web Developer' })).toHaveAttribute(
      'href',
      `/integrations/claude/${ID}/${ID}`,
    );
    expect(within(list).getByText('Recently active')).toBeVisible();
    expect(screen.queryByText('My Muse')).toBeNull();
    expect(screen.getByText('This does not prove Claude Duet')).toBeVisible();
  });

  it('show no agent of another provider', async () => {
    answer(answers);
    render(await IntegrationPage({ params: params('chatgpt') }));
    expect(screen.queryByText('Web Developer')).toBeNull();
    expect(screen.getByLabelText('Name')).toHaveValue('My ChatGPT');
  });

  it('say so when the agents cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answer({});
    render(await IntegrationPage({ params: params('claude') }));
    expect(screen.getByRole('alert')).toHaveTextContent('Claude agents could not be loaded');
  });

  const agentPage = (integration: string) =>
    IntegrationAgentPage({
      params: Promise.resolve({ integration, organizationId: ID, agentId: ID }),
      searchParams: Promise.resolve({}),
    });

  it('show an existing connection as it is, without connecting again', async () => {
    vi.stubGlobal('EventSource', QuietEventSource);
    answer(answers);
    render(await agentPage('claude'));
    expect(screen.getByRole('heading', { level: 1, name: 'Web Developer' })).toBeVisible();
    expect(screen.getByText('Recently active')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Connect again' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Leave message' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Create task' })).toBeVisible();
  });

  it('do not show an agent under another provider', async () => {
    answer(answers);
    await expect(agentPage('chatgpt')).rejects.toThrow();
  });
});
