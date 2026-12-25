import { createHash, randomBytes } from 'node:crypto';

/**
 * Format: agc_<key id>_<secret>
 *
 * - The key id (12 hex characters) identifies the row and is safe to show in the UI.
 * - The secret is 256 random bits. Because it cannot be guessed offline, a plain SHA-256 of the
 *   token is sufficient for storage; a slow password hash would add load without adding security.
 */
const TOKEN_PATTERN = /^agc_([0-9a-f]{12})_[A-Za-z0-9_-]{43}$/;

export interface GeneratedAgentCredential {
  /** Shown to the person once. Never store or log it. */
  token: string;
  keyId: string;
  secretHash: string;
}

export interface PresentedAgentCredential {
  keyId: string;
  secretHash: string;
}

const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

export function generateAgentCredential(): GeneratedAgentCredential {
  const keyId = randomBytes(6).toString('hex');
  const token = `agc_${keyId}_${randomBytes(32).toString('base64url')}`;
  return { token, keyId, secretHash: hashToken(token) };
}

/** Returns the lookup values for a presented token, or null when it is not one of ours. */
export function parseAgentCredential(token: string): PresentedAgentCredential | null {
  const keyId = TOKEN_PATTERN.exec(token)?.[1];
  return keyId ? { keyId, secretHash: hashToken(token) } : null;
}
