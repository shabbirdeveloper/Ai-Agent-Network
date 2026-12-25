import { createHash, randomBytes } from 'node:crypto';

const PREFIXES = { code: 'agz', access: 'agt', refresh: 'agr' } as const;
export type SecretKind = keyof typeof PREFIXES;

/** A value for the client and the hash to store. Never store or log the value. */
export interface GeneratedSecret {
  value: string;
  hash: string;
}

const sha256 = (value: string) => createHash('sha256').update(value, 'utf8');

/** 256 random bits, so a plain SHA-256 is enough for storage. See agent-credentials.ts. */
export function generateSecret(kind: SecretKind): GeneratedSecret {
  const value = `${PREFIXES[kind]}_${randomBytes(32).toString('base64url')}`;
  return { value, hash: sha256(value).digest('hex') };
}

/** Returns the stored form of a presented value, or null when it cannot be one of ours. */
export function hashSecret(kind: SecretKind, value: string): string | null {
  return value.startsWith(`${PREFIXES[kind]}_`) && /^[A-Za-z0-9_-]{43}$/.test(value.slice(4))
    ? sha256(value).digest('hex')
    : null;
}

/** The S256 challenge for a PKCE verifier, or null when the verifier is malformed. */
export function pkceChallenge(verifier: string): string | null {
  return /^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ? sha256(verifier).digest('base64url') : null;
}
