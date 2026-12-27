import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentHub } from '@/components/agents/agent-hub';
import { ProviderFacts } from '@/components/agents/provider-facts';
import { getAgentOverview } from '@/lib/platform-api';

const signedIn = { state: 'signed_in', email: null, accessToken: 'token' } as const;
const connection = {
  agentId: '00000000-0000-4000-8000-000000000001',
  agentName: 'My Muse',
  provider: 'meta_muse',
  status: 'connected',
  verifiedAt: '2026-12-25T10:00:00Z',
  clientName: 'Muse',
  providerConfirmed: true,
  organizationId: '00000000-0000-4000-8000-000000000002',
  organizationName: 'Acme',
  canManage: true,
};
const answer = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json(body, { status }))),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const badges = () =>
  screen
    .getAllByRole('group', { name: /Muse AI|Claude Duet|ChatGPT Dots/ })
    .map((card) => within(card).getByText(/connected$/i).textContent);

describe('agent overview', () => {
  it('shows all three agents as disconnected without contacting the API in preview', async () => {
    answer({});
    const { cards } = await getAgentOverview({ state: 'preview' });
    expect(fetch).not.toHaveBeenCalled();
    render(
      <>
        <AgentHub appName="Test" appLogo={null} cards={cards} />
        <ProviderFacts cards={cards} />
      </>,
    );
    for (const name of ['Muse AI', 'Claude Duet', 'ChatGPT Dots']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(badges()).toEqual(['Disconnected', 'Disconnected', 'Disconnected']);
    expect(screen.getByText(/whether your own muse can connect/i)).toBeInTheDocument();
  });

  it('shows connected only when the API reports a verified connection', async () => {
    answer({ connections: [connection] });
    const { cards } = await getAgentOverview(signedIn);
    render(
      <>
        <AgentHub appName="Test" appLogo={null} cards={cards} />
        <ProviderFacts cards={cards} />
      </>,
    );
    expect(badges()).toEqual(['Connected', 'Disconnected', 'Disconnected']);
    expect(screen.queryByText(/whether your own muse can connect/i)).not.toBeInTheDocument();
    expect(screen.getByText(/tasks you schedule in Muse/)).toBeInTheDocument();
  });

  it.each([
    ['an unverified claim', { connections: [{ ...connection, verifiedAt: null }] }, 200, true],
    [
      'a sign-in by some other app',
      { connections: [{ ...connection, providerConfirmed: false }] },
      200,
      true,
    ],
    ['an error', { error: {} }, 500, false],
    ['an unexpected body', { connections: [{ status: 'connected' }] }, 200, false],
  ])('stays disconnected after %s', async (_label, body, status, loaded) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answer(body, status);
    const overview = await getAgentOverview(signedIn);
    expect(overview.statusLoaded).toBe(loaded);
    expect(overview.cards.some((card) => card.connected)).toBe(false);
  });

  it('asks for connections and links at the same time', async () => {
    const waiting = new Map<string, (response: Response) => void>();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (url: string) =>
          new Promise<Response>((resolve) => waiting.set(new URL(url).pathname, resolve)),
      ),
    );
    const overview = getAgentOverview(signedIn);
    expect([...waiting.keys()].sort()).toEqual(['/v1/agent-links', '/v1/connections']);
    waiting.get('/v1/agent-links')?.(Response.json({ links: [] }));
    waiting.get('/v1/connections')?.(Response.json({ connections: [connection] }));
    expect((await overview).cards.map((card) => card.connected)).toEqual([true, false, false]);
  });

  it('puts connected agents first and says when each was last active', async () => {
    const idle = {
      ...connection,
      agentId: crypto.randomUUID(),
      agentName: 'Idle',
      status: 'disconnected',
    };
    const link = {
      agentId: connection.agentId,
      agentName: connection.agentName,
      provider: connection.provider,
      organizationId: connection.organizationId,
      organizationName: connection.organizationName,
      canManage: true,
      state: 'verified',
      scopes: [],
      verifiedAt: connection.verifiedAt,
      pingVerifiedAt: null,
      clientName: 'Muse',
      lastSuccess: { tool: 'ping', at: '2026-12-25T10:05:00Z' },
      lastFailure: null,
      reportedStatus: null,
    };
    answer({ connections: [idle, connection], links: [link] });
    const { cards } = await getAgentOverview(signedIn);
    render(<AgentHub appName="Test" appLogo={null} cards={cards} />);
    const links = screen.getAllByRole('link', { name: /My Muse|Idle/ });
    expect(links.map((element) => element.textContent)).toEqual([
      expect.stringMatching(/^My MuseLast activity 25 Dec 2026/),
      'IdleDisconnected',
    ]);
    expect(links[0]).toHaveAttribute(
      'href',
      `/integrations/muse/${connection.organizationId}/${connection.agentId}`,
    );
  });

  it('does not claim that an agent was never active when its activity is unknown', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answer({ connections: [connection] });
    const { cards } = await getAgentOverview(signedIn);
    render(<AgentHub appName="Test" appLogo={null} cards={cards} />);
    expect(screen.getByRole('link', { name: 'My Muse' })).toBeInTheDocument();
    expect(screen.queryByText(/no activity yet/i)).not.toBeInTheDocument();
  });

  it('renders agent names as text, never as markup', async () => {
    answer({ connections: [{ ...connection, agentName: '<img src=x onerror=alert(1)>' }] });
    const { cards } = await getAgentOverview(signedIn);
    const { container } = render(<AgentHub appName="Test" appLogo={null} cards={cards} />);
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the configured logo, or the first letter of the name without one', () => {
    const { container, rerender } = render(
      <AgentHub appName="Relay" appLogo="/brand/logo.webp" cards={[]} />,
    );
    expect(container.querySelector('img')).toHaveAttribute('src', '/brand/logo.webp');
    rerender(<AgentHub appName="Relay" appLogo={null} cards={[]} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('R')).toBeInTheDocument();
  });
});
