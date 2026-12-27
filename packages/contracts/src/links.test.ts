import { describe, expect, it } from 'vitest';
import { linkState, type LinkFacts } from './index.js';

const NOW = new Date('2026-12-25T12:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const none: LinkFacts = {
  disabled: false,
  hasLiveAccess: false,
  verifiedAt: null,
  lastSuccessAt: null,
  lastFailureAt: null,
  revokedAt: null,
  expiredAt: null,
};
const live = { hasLiveAccess: true, verifiedAt: ago(60) };

describe('linkState', () => {
  it.each<[string, Partial<LinkFacts>, string]>([
    ['nothing was issued', {}, 'registered'],
    ['access was never used', { hasLiveAccess: true }, 'pending_verification'],
    ['access was used', live, 'verified'],
    ['a tool ran just now', { ...live, lastSuccessAt: ago(1) }, 'recently_active'],
    ['a tool ran 15 minutes ago', { ...live, lastSuccessAt: ago(15) }, 'recently_active'],
    ['a tool ran 16 minutes ago', { ...live, lastSuccessAt: ago(16) }, 'verified'],
    ['the last sign-in failed', { ...live, lastFailureAt: ago(1) }, 'authentication_failed'],
    [
      'a sign-in failed before first use',
      { hasLiveAccess: true, lastFailureAt: ago(1) },
      'authentication_failed',
    ],
    ['it recovered after a failure', { ...live, lastFailureAt: ago(70) }, 'verified'],
    [
      'a tool ran after a failure',
      { ...live, lastFailureAt: ago(5), lastSuccessAt: ago(4) },
      'recently_active',
    ],
    ['access ran out', { expiredAt: ago(1), verifiedAt: ago(9) }, 'expired'],
    ['access was revoked', { revokedAt: ago(1), lastSuccessAt: ago(2) }, 'revoked'],
    ['access ran out after a revocation', { revokedAt: ago(9), expiredAt: ago(1) }, 'expired'],
    ['new access replaced a revoked one', { ...live, revokedAt: ago(90) }, 'verified'],
    [
      'new access was issued but not used',
      { hasLiveAccess: true, revokedAt: ago(9), lastSuccessAt: ago(10) },
      'pending_verification',
    ],
    ['the agent is disabled', { ...live, disabled: true }, 'revoked'],
  ])('when %s', (_label, facts, expected) => {
    expect(linkState({ ...none, ...facts }, NOW)).toBe(expected);
  });
});
