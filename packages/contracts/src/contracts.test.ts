import { describe, expect, it } from 'vitest';
import {
  AGENT_PROVIDERS,
  PROVIDER_CATALOG,
  createOrganizationSchema,
  isVerifiedConnection,
  issueCredentialSchema,
} from './index.js';

describe('isVerifiedConnection', () => {
  const verifiedAt = '2026-12-25T10:00:00Z';

  it.each([
    ['no connection', null],
    ['connected without verification', { status: 'connected', verifiedAt: null }],
    ['disconnected', { status: 'disconnected', verifiedAt: null }],
    ['pending', { status: 'pending', verifiedAt }],
    ['error', { status: 'error', verifiedAt }],
    ['revoked', { status: 'revoked', verifiedAt }],
  ] as const)('treats %s as disconnected', (_label, connection) => {
    expect(isVerifiedConnection(connection)).toBe(false);
  });

  it('accepts a connected status with a recorded verification', () => {
    expect(isVerifiedConnection({ status: 'connected', verifiedAt })).toBe(true);
  });
});

describe('input schemas', () => {
  it('rejects unknown scopes, duplicates, long lifetimes and extra fields', () => {
    const valid = { name: 'Laptop', scopes: ['mcp:connect'], expiresInDays: 30 };
    expect(issueCredentialSchema.safeParse(valid).success).toBe(true);
    for (const patch of [
      { scopes: ['admin'] },
      { scopes: [] },
      { scopes: ['mcp:ping', 'mcp:ping'] },
      { expiresInDays: 91 },
      { expiresInDays: 0 },
      { organizationId: 'x' },
    ]) {
      expect(issueCredentialSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
    }
  });

  it('accepts only simple slugs', () => {
    const parse = (slug: string) => createOrganizationSchema.safeParse({ name: 'A', slug }).success;
    expect(parse('acme-labs')).toBe(true);
    for (const slug of ['Acme', '-acme', 'acme--labs', 'a/../b', 'ab']) {
      expect(parse(slug)).toBe(false);
    }
  });
});

it('describes every provider', () => {
  expect(Object.keys(PROVIDER_CATALOG).sort()).toEqual([...AGENT_PROVIDERS].sort());
});
