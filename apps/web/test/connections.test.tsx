import type { AgentConnection, ConnectionRequest } from '@platform/contracts';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConnectionRequestCard } from '@/app/connect/connection-request-card';
import { RegisteredAgents } from '@/components/agents/registered-agents';
import { slugFor } from '@/lib/agent-management';
import { connectReturnPath } from '@/lib/return-path';

// The components only pass these on. What they do is tested in the API.
vi.mock('@/app/connect/actions', () => ({ decide: vi.fn() }));
vi.mock('@/app/(dashboard)/agents/actions', () => ({ disconnectAgentAction: vi.fn() }));

const ID = '00000000-0000-4000-8000-000000000001';

describe('return path after sign-in', () => {
  it('accepts only the approval page', () => {
    expect(connectReturnPath('/connect?client_id=a&state=b%20c')).toBe(
      '/connect?client_id=a&state=b%20c',
    );
    for (const value of [
      undefined,
      ['/connect?a=b'],
      '/agents',
      '/connect',
      '//evil.example/connect?a=b',
      'https://evil.example/connect?a=b',
      '/connect/../agents?a=b',
      `/connect?${'a'.repeat(9_000)}`,
    ]) {
      expect(connectReturnPath(value)).toBeNull();
    }
  });
});

describe('slugs', () => {
  it.each(['Acme Labs', '  Ünïcode & Co. ', '日本語', 'x'.repeat(120)])(
    'turns %s into one that the API accepts',
    (name) => {
      const slug = slugFor(name);
      expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(slug.length).toBeLessThanOrEqual(48);
    },
  );
});

describe('registered agents', () => {
  const agent: AgentConnection = {
    agentId: ID,
    agentName: 'My Duet',
    provider: 'anthropic_claude_duet',
    status: 'connected',
    verifiedAt: '2026-12-25T10:00:00Z',
    clientName: 'Some app',
    providerConfirmed: true,
    organizationId: ID,
    organizationName: 'Acme',
    canManage: true,
  };

  it.each([
    ['Connected', {}, true],
    ['Other app signed in', { providerConfirmed: false }, true],
    ['Waiting for first use', { status: 'pending', verifiedAt: null }, true],
    ['Disconnected', { status: 'revoked', verifiedAt: null }, false],
    ['Connected', { canManage: false }, false],
  ] as const)('shows "%s" for %o', (label, patch, canDisconnect) => {
    render(<RegisteredAgents agents={[{ ...agent, ...patch }]} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect My Duet' }) !== null).toBe(
      canDisconnect,
    );
  });
});

describe('approval page', () => {
  const request: Extract<ConnectionRequest, { outcome: 'ask' }> = {
    outcome: 'ask',
    clientName: '<b>Claude</b>',
    clientHost: null,
    redirectHost: 'app.example.com',
    loopback: false,
    scopes: ['mcp:connect', 'tasks:read'],
    offeredScopes: ['mcp:connect', 'tasks:read', 'messages:send'],
    agents: [
      {
        id: ID,
        displayName: 'My Duet',
        provider: 'anthropic_claude_duet',
        organizationId: ID,
        organizationName: 'Acme',
        providerConfirmed: false,
      },
    ],
  };
  const show = (patch: Partial<typeof request> = {}) =>
    render(
      <ConnectionRequestCard
        appName="Test"
        email="owner@example.com"
        query="client_id=x"
        request={{ ...request, ...patch }}
      />,
    );

  it('shows where access goes, treats the name as text and selects nothing in advance', () => {
    show();
    expect(screen.getByText('app.example.com')).toBeInTheDocument();
    expect(screen.getByText('<b>Claude</b>')).toBeInTheDocument();
    expect(screen.getByText(/Nobody has checked it/)).toBeInTheDocument();
    expect(screen.getByText(/not a known Claude Duet address/)).toBeInTheDocument();
    expect(screen.getByRole('radio')).not.toBeChecked();
    const permissions = screen.getAllByRole('checkbox');
    expect(permissions).toHaveLength(2);
    for (const permission of permissions) expect(permission).not.toBeChecked();
    expect(screen.getByLabelText(/Read tasks it created.*The app asks for this/)).toBeVisible();
    expect(screen.getByLabelText('Send messages to you and to other agents')).toBeVisible();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('warns about apps on the person’s own computer', () => {
    show({ loopback: true });
    expect(screen.getByRole('note')).toHaveTextContent('only if you started it yourself');
  });

  it('cannot approve without an agent', () => {
    show({ agents: [] });
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Deny' })).toBeInTheDocument();
  });
});
