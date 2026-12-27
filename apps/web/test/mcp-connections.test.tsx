import {
  LINK_STATES,
  type AgentCredentialSummary,
  type AgentLink,
  type ApprovalRequest,
} from '@platform/contracts';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { issueCredentialAction } from '@/app/(dashboard)/connections/actions';
import { AgentAccessSection } from '@/components/connections/agent-access';
import { AgentLinks } from '@/components/connections/agent-links';
import { ApprovalRequests } from '@/components/connections/approval-requests';
import { IssueCredential } from '@/components/connections/issue-credential';
import { STATE_LABELS } from '@/components/connections/labels';
import { testEndpoint } from '@/lib/connections';
import { isLoopback } from '@/lib/loopback';

vi.mock('@/app/(dashboard)/connections/actions', () => ({
  decideApprovalAction: vi.fn(),
  issueCredentialAction: vi.fn(),
  revokeAccessAction: vi.fn(),
}));

const ID = '00000000-0000-4000-8000-000000000001';
const AT = '2026-12-25T10:00:00Z';

const link: AgentLink = {
  agentId: ID,
  agentName: 'Planner',
  provider: 'openai_chatgpt_dots',
  organizationId: ID,
  organizationName: 'Acme',
  canManage: true,
  state: 'verified',
  scopes: ['mcp:connect', 'tasks:read'],
  verifiedAt: AT,
  pingVerifiedAt: null,
  clientName: null,
  lastSuccess: null,
  lastFailure: null,
  reportedStatus: null,
};

describe('agent states', () => {
  it.each(LINK_STATES)('%s is shown and never as online', (state) => {
    render(<AgentLinks links={[{ ...link, state }]} />);
    const { label, meaning } = STATE_LABELS[state];
    expect(screen.getByText(label)).toBeVisible();
    expect(screen.getByText(meaning)).toBeVisible();
    expect(label).not.toMatch(/online|connected/i);
  });

  it('shows granted permissions and the last successful call', () => {
    render(<AgentLinks links={[{ ...link, lastSuccess: { tool: 'get_tasks', at: AT } }]} />);
    expect(screen.getByText('Read tasks it created or was given')).toBeVisible();
    expect(screen.getByText('get_tasks')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Planner' })).toHaveAttribute(
      'href',
      `/connections/${ID}/${ID}`,
    );
  });
});

describe('credentials', () => {
  const credential: AgentCredentialSummary = {
    id: ID,
    agentId: ID,
    name: 'laptop',
    keyId: 'key',
    scopes: ['mcp:connect'],
    expiresAt: '2027-01-01T00:00:00Z',
    lastUsedAt: null,
    revokedAt: null,
    createdAt: AT,
  };

  it.each([
    ['live', {}, true],
    ['revoked', { revokedAt: AT }, false],
    ['expired', { expiresAt: AT }, false],
  ] as const)('a %s credential can be revoked: %o', (_name, patch, canRevoke) => {
    render(
      <AgentAccessSection
        agent={{ organizationId: ID, agentId: ID }}
        grants={[]}
        credentials={[{ ...credential, ...patch }]}
        now={new Date('2026-12-26T00:00:00Z')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Revoke laptop' }) !== null).toBe(canRevoke);
  });

  it('keeps the choices when creation is refused, then shows the token once', async () => {
    vi.mocked(issueCredentialAction)
      .mockResolvedValueOnce({ error: 'Not now.', token: null })
      .mockResolvedValueOnce({ error: null, token: 'example-token' });
    render(<IssueCredential organizationId={ID} agentId={ID} />);
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'laptop' } });
    fireEvent.click(screen.getByLabelText('Test the connection'));
    fireEvent.click(screen.getByRole('button', { name: 'Create credential' }));
    expect(await screen.findByText('Not now.')).toBeVisible();
    expect(screen.getByLabelText('Name')).toHaveValue('laptop');
    expect(screen.getByLabelText('Test the connection')).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Create credential' }));
    expect(await screen.findByText('example-token')).toBeVisible();
    const sent = vi.mocked(issueCredentialAction).mock.lastCall?.[1];
    expect(sent?.getAll('scopes')).toEqual(['mcp:ping']);

    fireEvent.click(screen.getByRole('button', { name: 'I have copied it' }));
    expect(screen.queryByText('example-token')).toBeNull();
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });
});

describe('approval requests', () => {
  const request: ApprovalRequest = {
    id: ID,
    organizationId: ID,
    agentId: ID,
    agentName: 'Planner',
    title: '<img src=x onerror=alert(1)>',
    details: null,
    status: 'pending',
    canDecide: true,
    createdAt: AT,
    expiresAt: AT,
    decidedAt: null,
  };

  it('shows the agent’s words as text', () => {
    render(<ApprovalRequests requests={[request]} />);
    expect(screen.getByText(request.title)).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
  });

  it.each([
    ['a member', { canDecide: false }],
    ['a closed request', { status: 'denied' }],
  ] as const)('offers no decision for %s', (_name, patch) => {
    render(<ApprovalRequests requests={[{ ...request, ...patch }]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('server test', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const answer = (overrides: { resource?: string; status?: number } = {}) =>
    vi.fn((url: string) => {
      if (url.endsWith('/health/ready')) {
        return Promise.resolve(
          Response.json({ service: 'mcp', status: 'ready', checks: { database: 'ok' } }),
        );
      }
      if (url.includes('/.well-known/')) {
        return Promise.resolve(
          Response.json({
            resource: overrides.resource ?? 'http://localhost:4100/mcp',
            authorization_servers: ['http://localhost:4100'],
          }),
        );
      }
      return Promise.resolve(
        new Response(null, {
          status: overrides.status ?? 401,
          headers: { 'www-authenticate': 'Bearer' },
        }),
      );
    });
  const results = async () => (await testEndpoint()).map(({ passed }) => passed);

  it('passes only when every part answers as it should', async () => {
    vi.stubGlobal('fetch', answer());
    expect(await results()).toEqual([true, true, true]);
    vi.stubGlobal('fetch', answer({ resource: 'https://other.example/mcp' }));
    expect(await results()).toEqual([true, false, true]);
    // A server that lets anyone in must never pass.
    vi.stubGlobal('fetch', answer({ status: 200 }));
    expect(await results()).toEqual([true, true, false]);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('refused')));
    expect(await results()).toEqual([false, false, false]);
  });
});

it('recognises addresses that only this computer can reach', () => {
  expect(isLoopback('http://localhost:4100/mcp')).toBe(true);
  expect(isLoopback('http://127.0.0.1/mcp')).toBe(true);
  expect(isLoopback('https://localhost.example.com/mcp')).toBe(false);
  expect(isLoopback('http://localhost.example.com/mcp')).toBe(false);
});
