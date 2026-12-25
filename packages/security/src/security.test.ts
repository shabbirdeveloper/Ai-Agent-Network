import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  InvalidUserTokenError,
  createUserTokenVerifier,
  generateAgentCredential,
  parseAgentCredential,
  type UserTokenVerifier,
} from './index.js';

describe('agent credentials', () => {
  it('round-trips a generated token to the stored lookup values', () => {
    const { token, keyId, secretHash } = generateAgentCredential();
    expect(parseAgentCredential(token)).toEqual({ keyId, secretHash });
    expect(secretHash).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toContain(secretHash);
  });

  it('never repeats a token', () => {
    const tokens = Array.from({ length: 200 }, () => generateAgentCredential().token);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it.each(['', 'agc_', 'agc_000000000000_short', 'Bearer x', `agc_ZZZZZZZZZZZZ_${'a'.repeat(43)}`])(
    'rejects malformed token %j',
    (token) => {
      expect(parseAgentCredential(token)).toBeNull();
    },
  );
});

describe('user tokens', () => {
  const url = 'https://project.supabase.co';
  const userId = '11111111-1111-4111-8111-111111111111';
  let verify: UserTokenVerifier;
  let privateKey: CryptoKey;

  const sign = (claims: Record<string, unknown> = {}, issuer = `${url}/auth/v1`, expiry = '5m') =>
    new SignJWT({ role: 'authenticated', ...claims })
      .setProtectedHeader({ alg: 'ES256', kid: 'test' })
      .setSubject(userId)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setExpirationTime(expiry)
      .sign(privateKey);

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    privateKey = pair.privateKey;
    const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test', alg: 'ES256' };
    verify = createUserTokenVerifier(url, createLocalJWKSet({ keys: [jwk] }));
  });

  it('accepts a valid token', async () => {
    await expect(verify(await sign())).resolves.toMatchObject({ id: userId });
  });

  it('rejects wrong issuer, expired, service role and anonymous tokens', async () => {
    const tokens = await Promise.all([
      sign({}, 'https://evil.example/auth/v1'),
      sign({}, undefined, '-1m'),
      sign({ role: 'service_role' }),
      sign({ is_anonymous: true }),
    ]);
    for (const token of tokens) {
      await expect(verify(token)).rejects.toBeInstanceOf(InvalidUserTokenError);
    }
  });

  it('rejects symmetric and unsigned tokens', async () => {
    const symmetric = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(`${url}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('a-shared-secret-that-is-long-enough'));
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode({ alg: 'none' })}.${encode({ sub: userId, role: 'authenticated' })}.`;
    for (const token of [symmetric, unsigned, 'garbage']) {
      await expect(verify(token)).rejects.toBeInstanceOf(InvalidUserTokenError);
    }
  });

  it('reports unreachable keys as a service failure, not a bad token', async () => {
    const failing = createUserTokenVerifier(url, () => Promise.reject(new Error('offline')));
    await expect(failing(await sign())).rejects.toThrow('offline');
  });
});
