import { securityEventKindSchema, type AgentLink } from '@platform/contracts';
import { describe, expect, it } from 'vitest';
import {
  connectionProof,
  endpointProblem,
  isPingVerified,
  nextStep,
  signInAdvice,
} from '../src/index.js';

const AT = '2026-12-27T08:38:23Z';
const link = {
  state: 'verified',
  pingVerifiedAt: AT,
  clientName: 'Claude',
  lastFailure: null,
  scopes: ['mcp:connect', 'mcp:ping'],
} satisfies Partial<AgentLink>;
const connection = { status: 'connected', verifiedAt: AT, providerConfirmed: true } as const;

describe('proof of a connection', () => {
  it('needs a confirmed sign-in and a ping', () => {
    expect(connectionProof(link, connection)).toBe('provider');
    expect(connectionProof({ ...link, pingVerifiedAt: null }, connection)).toBe('none');
  });

  it('tells other clients apart from the provider', () => {
    expect(connectionProof(link, { ...connection, providerConfirmed: false })).toBe('other_app');
    expect(connectionProof(link, undefined)).toBe('token');
    expect(connectionProof(link, { ...connection, status: 'revoked' })).toBe('token');
    expect(connectionProof({ ...link, clientName: 'mock-mcp-client' }, connection)).toBe(
      'simulated',
    );
  });

  it('ends with the access', () => {
    for (const state of ['registered', 'expired', 'revoked', 'authentication_failed'] as const) {
      expect(connectionProof({ ...link, state }, connection)).toBe('none');
      expect(isPingVerified({ ...link, state })).toBe(false);
    }
  });
});

describe('advice', () => {
  const advice = signInAdvice('Claude');

  it('covers every failure and never mentions a token to copy', () => {
    for (const kind of securityEventKindSchema.options) {
      expect(advice[kind]).not.toBe('');
      expect(advice[kind]).not.toContain('token');
    }
  });

  it('names the app that has to act', () => {
    expect(nextStep(link, 'Claude', advice)).toBeNull();
    expect(nextStep({ ...link, pingVerifiedAt: null }, 'Claude', advice)).toContain(
      'Claude signed in',
    );
  });
});

it('explains why an address cannot be reached', () => {
  const claude = { name: 'Claude', vendor: 'Anthropic' };
  expect(endpointProblem('https://mcp.example.com/mcp', claude)).toBeNull();
  expect(endpointProblem('http://localhost:4100/mcp', claude)).toContain('Anthropic’s cloud');
  expect(endpointProblem('http://mcp.example.com/mcp', claude)).toContain('Claude needs');
});
