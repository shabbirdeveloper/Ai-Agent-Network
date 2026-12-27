import type { AgentExchange, AgentGrant, AgentLink, ConnectionStep } from '@platform/contracts';
import type { MuseAuthMethod } from '@platform/muse';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { postMessageAction } from '@/app/(dashboard)/integrations/actions';
import { issueMuseCredentialAction } from '@/app/(dashboard)/integrations/muse/actions';
import { CopyBlock } from '@/components/integrations/copy-block';
import { Exchange } from '@/components/integrations/exchange';
import { StatusCard } from '@/components/integrations/status-card';
import { StepDetails } from '@/components/integrations/step-details';
import { CredentialForm } from '@/components/muse/forms';
import { museStatus } from '@/components/muse/status';
import { ConnectionWizard } from '@/components/muse/wizard';
import { liveStream, type LiveSession } from '@/lib/live';
import { getAgentOverview } from '@/lib/platform-api';

vi.mock('@/app/(dashboard)/integrations/actions', () => ({
  createTaskAction: vi.fn(),
  disconnectAgentAction: vi.fn(),
  postMessageAction: vi.fn(),
  registerAgentAction: vi.fn(),
  renameAgentAction: vi.fn(),
}));
vi.mock('@/app/(dashboard)/integrations/muse/actions', () => ({
  issueMuseCredentialAction: vi.fn(),
}));

const ID = '00000000-0000-4000-8000-000000000001';
const AT = '2026-12-25T10:00:00Z';
const agent = { organizationId: ID, agentId: ID };

const link: AgentLink = {
  agentId: ID,
  agentName: 'My Muse',
  provider: 'meta_muse',
  organizationId: ID,
  organizationName: 'Acme',
  canManage: true,
  state: 'registered',
  scopes: [],
  verifiedAt: null,
  pingVerifiedAt: null,
  clientName: null,
  lastSuccess: null,
  lastFailure: null,
  reportedStatus: null,
};
const used: AgentLink = {
  ...link,
  state: 'recently_active',
  scopes: ['mcp:connect', 'mcp:ping'],
  verifiedAt: AT,
  clientName: 'Muse',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('status', () => {
  const show = (shown: AgentLink) => render(<StatusCard link={shown} view={museStatus(shown)} />);

  it('is not verified by a sign-in alone', () => {
    show(used);
    expect(screen.getByText('Pending verification')).toBeVisible();
    expect(screen.queryByText('Recently active')).toBeNull();
  });

  it('is verified after a ping', () => {
    show({ ...used, pingVerifiedAt: AT });
    expect(screen.getByText('Recently active')).toBeVisible();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('labels a test client as simulated', () => {
    show({ ...used, pingVerifiedAt: AT, clientName: 'mock-mcp-client' });
    expect(screen.getByText('Simulated: recently active')).toBeVisible();
    expect(screen.getByRole('note')).toHaveTextContent('This is a test client, not Muse');
  });
});

describe('wizard', () => {
  const grant: AgentGrant = {
    id: ID,
    agentId: ID,
    clientName: 'Muse',
    redirectHost: 'agent.meta.ai',
    providerConfirmed: true,
    activatedAt: AT,
    scopes: ['mcp:connect', 'mcp:ping'],
    expiresAt: '2027-01-01T00:00:00Z',
    lastUsedAt: AT,
    revokedAt: null,
  };
  const step: ConnectionStep = {
    credentialId: ID,
    step: 'initialized',
    clientName: 'Muse',
    clientVersion: null,
    protocolVersion: '2025-11-25',
    occurrences: 1,
    firstAt: AT,
    lastAt: AT,
  };
  const show = (
    patch: {
      link?: AgentLink;
      method?: MuseAuthMethod;
      grants?: AgentGrant[];
      steps?: ConnectionStep[];
      endpoint?: string;
    } = {},
  ) =>
    render(
      <ConnectionWizard
        agent={agent}
        link={link}
        method="oauth"
        path="/x"
        endpoint="https://mcp.example.com/mcp"
        oauth={{
          clientId: 'client',
          authorizationUrl: 'https://mcp.example.com/oauth/authorize',
          tokenUrl: 'https://mcp.example.com/oauth/token',
        }}
        grants={[]}
        credentials={[]}
        steps={[]}
        now={new Date('2026-12-26T00:00:00Z')}
        {...patch}
      />,
    );
  const current = () =>
    document.querySelector('[aria-current="step"] > details > summary')?.textContent;

  it('has seven steps and starts with nothing but the registration done', () => {
    show();
    expect(document.querySelectorAll('ol > li > details')).toHaveLength(7);
    expect(screen.getAllByText('Done')).toHaveLength(1);
    expect(current()).toContain('4. Copy the setup message');
  });

  it('asks for permissions first when a token is used, with nothing ticked', () => {
    show({ method: 'token' });
    expect(current()).toContain('3. Create its access');
    for (const box of screen.getAllByRole('checkbox', { hidden: true })) {
      expect(box).not.toBeChecked();
    }
  });

  it('keeps a finished step open, so that a new token stays on screen', () => {
    const { rerender } = render(
      <StepDetails current summary="Create">
        token
      </StepDetails>,
    );
    rerender(
      <StepDetails current={false} summary="Create">
        token
      </StepDetails>,
    );
    expect(screen.getByText('token')).toBeVisible();
  });

  it('waits for the ping although Muse has signed in', () => {
    show({ link: used, grants: [grant], steps: [step] });
    expect(current()).toContain('6. Wait for Muse to call');
    expect(screen.getByText(/Tools listed:/)).toHaveTextContent('waiting');
    expect(screen.getByText(/Ping completed:/)).toHaveTextContent('waiting');
    expect(screen.getByText(/MCP session opened:/)).not.toHaveTextContent('waiting');
  });

  it('is finished after the ping', () => {
    show({ link: { ...used, pingVerifiedAt: AT }, grants: [grant], steps: [step] });
    expect(current()).toBeUndefined();
    expect(screen.getAllByText('Done')).toHaveLength(7);
  });

  it('does not count steps that ended access had reached', () => {
    show({
      link: { ...link, state: 'revoked' },
      grants: [{ ...grant, revokedAt: AT }],
      steps: [step],
    });
    expect(screen.getByText(/MCP session opened:/)).toHaveTextContent('waiting');
    expect(screen.getAllByText('Done')).toHaveLength(1);
  });

  it('says so when Muse cannot reach the address', () => {
    show({ endpoint: 'http://localhost:4100/mcp' });
    expect(screen.getByRole('note')).toHaveTextContent('Muse cannot connect to this address yet');
  });
});

describe('access token', () => {
  it('is shown once and replaced by an empty form', async () => {
    vi.mocked(issueMuseCredentialAction).mockResolvedValueOnce({ error: null, token: 'secret' });
    render(<CredentialForm agent={agent} keepPermissions={false} />);
    fireEvent.click(screen.getByLabelText('Read tasks it created or was given'));
    fireEvent.click(screen.getByRole('button', { name: 'Create access token' }));
    expect(await screen.findByText('secret')).toBeVisible();
    const sent = vi.mocked(issueMuseCredentialAction).mock.lastCall?.[1];
    expect(sent?.getAll('scopes')).toEqual(['tasks:read']);
    fireEvent.click(screen.getByRole('button', { name: 'I have saved it in Muse' }));
    expect(screen.queryByText('secret')).toBeNull();
  });

  it('can be copied, or selected when copying is blocked', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<CopyBlock label="token" text="secret" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy token' }));
    expect(await screen.findByText('Copied.')).toBeVisible();
    expect(writeText).toHaveBeenCalledWith('secret');
    fireEvent.click(screen.getByRole('button', { name: 'Copy token' }));
    expect(await screen.findByText(/Select the text instead/)).toBeVisible();
  });
});

describe('messages and tasks', () => {
  const exchange: AgentExchange = {
    canWrite: true,
    messages: [
      {
        id: ID,
        direction: 'from_agent',
        counterpart: null,
        withPeople: true,
        body: '<img src=x onerror=alert(1)>',
        createdAt: AT,
      },
    ],
    tasks: [
      {
        id: ID,
        title: 'Say hello',
        description: null,
        status: 'completed',
        createdAt: AT,
        updatedAt: AT,
        result: { body: 'Hello', submittedAt: AT },
      },
    ],
  };
  const show = (patch: Partial<AgentExchange> = {}) =>
    render(
      <Exchange
        agent={agent}
        agentName="My Muse"
        exchange={{ ...exchange, ...patch }}
        scopes={['messages:read', 'tasks:read']}
      />,
    );

  it('show what the agent wrote as text', () => {
    show();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
    const task = screen.getByText('Say hello').closest('li');
    if (!task) throw new Error('no task');
    expect(within(task).getByText('Completed')).toBeVisible();
    expect(within(task).getByText('Hello')).toBeVisible();
  });

  it('cannot be written by a viewer', () => {
    show({ canWrite: false });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keep a refused message and clear an accepted one', async () => {
    vi.mocked(postMessageAction)
      .mockResolvedValueOnce({ error: 'Not now.' })
      .mockResolvedValueOnce({ error: null });
    show();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Leave message' }));
    expect(await screen.findByText('Not now.')).toBeVisible();
    expect(screen.getByLabelText('Message')).toHaveValue('Hi');
    fireEvent.click(screen.getByRole('button', { name: 'Leave message' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Message')).toHaveValue('');
    });
  });
});

describe('agents page', () => {
  const overview = async (patch: Partial<AgentLink>) => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          Response.json(
            url.endsWith('/agent-links') ? { links: [{ ...used, ...patch }] } : { connections: [] },
          ),
        ),
      ),
    );
    const { cards } = await getAgentOverview({
      state: 'signed_in',
      email: null,
      accessToken: 'token',
    });
    return cards.map(({ connected, verifiedByToken }) => [connected, verifiedByToken]);
  };
  const nothing = [false, false];

  it('shows a Muse token that completed a ping apart from a confirmed sign-in', async () => {
    expect(await overview({ pingVerifiedAt: AT })).toEqual([[false, true], nothing, nothing]);
  });

  it.each([
    ['a sign-in without a ping', {}],
    ['a simulated client', { pingVerifiedAt: AT, clientName: 'mock-mcp-client' }],
    ['revoked access', { pingVerifiedAt: AT, state: 'revoked' }],
  ] as const)('does not count %s', async (_name, patch) => {
    expect(await overview(patch)).toEqual([nothing, nothing, nothing]);
  });
});

describe('live updates', () => {
  type Subscribe = NonNullable<Parameters<typeof liveStream>[3]>;
  const session = (userId: string, seconds = 3_600): LiveSession => ({
    userId,
    accessToken: 'token',
    expiresAt: Math.floor(Date.now() / 1_000) + seconds,
  });
  const read = async (stream: ReadableStream<Uint8Array> | null) => new Response(stream).text();

  it('send signals without data and stop listening when the page is closed', async () => {
    const unsubscribe = vi.fn();
    let change: () => void = () => undefined;
    const subscribe: Subscribe = (_session, _organization, onChange, onStatus) => {
      change = onChange;
      queueMicrotask(() => {
        onStatus(true);
      });
      return unsubscribe;
    };
    const page = new AbortController();
    const stream = liveStream(session('a'), ID, page.signal, subscribe);
    await Promise.resolve();
    change();
    page.abort();
    expect(await read(stream)).toBe('event: ready\ndata: 1\n\nevent: changed\ndata: 1\n\n');
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('end when the session ends', async () => {
    vi.useFakeTimers();
    const unsubscribe = vi.fn();
    liveStream(session('b', 60), ID, new AbortController().signal, () => unsubscribe);
    await vi.advanceTimersByTimeAsync(58_000);
    expect(unsubscribe).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('end when listening is refused, even at once', async () => {
    const unsubscribe = vi.fn();
    const subscribe: Subscribe = (_session, _organization, _change, onStatus) => {
      onStatus(false);
      return unsubscribe;
    };
    expect(await read(liveStream(session('c'), ID, new AbortController().signal, subscribe))).toBe(
      '',
    );
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('are limited per person, and closing a page frees its place', () => {
    const pages = Array.from({ length: 7 }, () => new AbortController());
    const open = (page: AbortController | undefined, person = 'd') =>
      page && liveStream(session(person), ID, page.signal, () => () => undefined);
    for (const page of pages.slice(0, 6)) expect(open(page)).not.toBeNull();
    expect(open(pages[6])).toBeNull();
    expect(open(pages[6], 'e')).not.toBeNull();
    pages[0]?.abort();
    expect(open(new AbortController())).not.toBeNull();
    for (const page of pages) page.abort();
  });
});
