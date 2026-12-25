import {
  AGENT_TOOLS,
  securityEventKindSchema,
  type AgentLink,
  type AgentScope,
} from '@platform/contracts';
import { describe, expect, it } from 'vitest';
import {
  EXPECTED_MESSAGE,
  MUSE_CHOICES,
  MUSE_TOOLS,
  TEST_PROMPTS,
  endpointProblem,
  failureAdvice,
  isMuseVerified,
  isRealConnection,
  issueMuseCredentialSchema,
  museScopes,
  museState,
  nextStep,
  setupMessage,
} from '../src/index.js';

describe('permissions', () => {
  it('start with signing in and ping, and add only what was chosen', () => {
    expect(museScopes([])).toEqual(['mcp:connect', 'mcp:ping']);
    expect(museScopes(['tasks:read', 'tasks:read'])).toEqual([
      'mcp:connect',
      'mcp:ping',
      'tasks:read',
    ]);
  });

  it('offer nothing beyond the eight Muse tools', () => {
    const needed = new Set<AgentScope>(MUSE_TOOLS.map((tool) => AGENT_TOOLS[tool]));
    expect(MUSE_CHOICES.every((scope) => needed.has(scope))).toBe(true);
    const refuse = (scope: string) =>
      issueMuseCredentialSchema.safeParse({ choices: [scope], expiresInDays: 1 }).success;
    expect(refuse('tasks:assign')).toBe(false);
    expect(refuse('approvals:request')).toBe(false);
    expect(refuse('admin')).toBe(false);
  });
});

describe('addresses for Muse', () => {
  it.each([
    'http://localhost:4100/mcp',
    'https://localhost/mcp',
    'https://127.0.0.1/mcp',
    'https://192.168.1.4/mcp',
    'https://172.20.0.1/mcp',
    'https://[::1]/mcp',
    'https://server/mcp',
    'https://mcp.local/mcp',
    'http://mcp.example.com/mcp',
    'not an address',
  ])('%s is refused', (endpoint) => {
    expect(endpointProblem(endpoint)).not.toBeNull();
  });

  it('accepts a public https address', () => {
    expect(endpointProblem('https://mcp.example.com/mcp')).toBeNull();
  });
});

describe('texts for Muse', () => {
  it('name the address and keep tokens out of the chat', () => {
    const endpoint = 'https://mcp.example.com/mcp';
    expect(setupMessage(endpoint, 'oauth')).toContain(endpoint);
    expect(setupMessage(endpoint, 'token')).toContain('never in this chat');
    expect(setupMessage(endpoint, 'token')).not.toContain('agc_');
  });

  it('ask for the expected message word for word', () => {
    expect(TEST_PROMPTS.some(({ prompt }) => prompt.includes(EXPECTED_MESSAGE))).toBe(true);
  });
});

describe('state', () => {
  const AT = '2026-12-25T10:00:00Z';
  const link = {
    state: 'verified',
    pingVerifiedAt: AT,
    clientName: 'Muse',
    lastFailure: null,
    scopes: ['mcp:connect', 'mcp:ping'],
  } satisfies Partial<AgentLink>;

  it('is verified only after a ping with live access', () => {
    expect(isMuseVerified(link)).toBe(true);
    expect(museState({ ...link, pingVerifiedAt: null })).toBe('pending_verification');
    for (const state of ['registered', 'pending_verification', 'expired', 'revoked'] as const) {
      expect(isMuseVerified({ ...link, state })).toBe(false);
    }
  });

  it('never counts a simulated client as a real connection', () => {
    expect(isRealConnection(link)).toBe(true);
    expect(isRealConnection({ ...link, clientName: 'mock-mcp-client' })).toBe(false);
  });

  it('says what to do next', () => {
    expect(nextStep(link)).toBeNull();
    expect(nextStep({ ...link, pingVerifiedAt: null, scopes: ['mcp:connect'] })).toContain('tick');
    expect(nextStep({ ...link, state: 'expired' })).toContain('run out');
    expect(
      nextStep({
        ...link,
        state: 'authentication_failed',
        lastFailure: { kind: 'credential_revoked', at: AT },
      }),
    ).toBe(failureAdvice('credential_revoked'));
    for (const kind of securityEventKindSchema.options) expect(failureAdvice(kind)).not.toBe('');
  });
});
