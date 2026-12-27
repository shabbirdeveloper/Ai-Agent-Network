import {
  isSimulatedClient,
  isVerifiedConnection,
  type AgentConnection,
  type AgentLink,
  type LinkState,
  type SecurityEventKind,
} from '@platform/contracts';

/**
 * The state of a guided connection. Access that was only signed in with counts as waiting: it is
 * verified once ping has run with access that is still live.
 */
export function guidedState(link: Pick<AgentLink, 'state' | 'pingVerifiedAt'>): LinkState {
  const used = link.state === 'verified' || link.state === 'recently_active';
  return used && !link.pingVerifiedAt ? 'pending_verification' : link.state;
}

export const isPingVerified = (link: Pick<AgentLink, 'state' | 'pingVerifiedAt'>): boolean =>
  ['verified', 'recently_active'].includes(guidedState(link));

/** Verified, and not by one of our own test clients. */
export const isRealConnection = (
  link: Pick<AgentLink, 'state' | 'pingVerifiedAt' | 'clientName'>,
): boolean => isPingVerified(link) && !isSimulatedClient(link.clientName);

export type FailureAdvice = Readonly<Record<SecurityEventKind, string>>;

/** What a person can do about a recorded failure of an agent that signs in with OAuth. */
export const signInAdvice = (name: string): FailureAdvice => ({
  bad_secret: `${name} sent access that the server does not know. Connect again.`,
  credential_expired: 'The access has run out. Connect again.',
  credential_revoked: `${name} still uses access that was ended. Connect again.`,
  wrong_audience:
    'The sign-in was for another server address. Remove the connector and add it again.',
  code_reuse: 'A sign-in code was used twice, so the connection was ended. Connect again.',
  refresh_reuse: 'An old sign-in was used again, so the connection was ended. Connect again.',
  tool_not_permitted: `${name} tried a tool that you have not allowed.`,
  rate_limited: `${name} called too often and has to wait a minute.`,
});

/** What a person can do in each state, or null when nothing is needed. */
export function nextStep(
  link: Pick<AgentLink, 'state' | 'pingVerifiedAt' | 'lastFailure' | 'scopes'>,
  name: string,
  advice: FailureAdvice,
): string | null {
  switch (guidedState(link)) {
    case 'authentication_failed':
      return link.lastFailure ? advice[link.lastFailure.kind] : 'Connect again.';
    case 'expired':
      return 'Its access has run out. Connect it again below.';
    case 'revoked':
      return 'Its access was ended. Connect it again below if you want to use it.';
    case 'pending_verification':
      if (!link.scopes.includes('mcp:ping')) {
        return `${name} may not run the ping tool, so the connection cannot be verified. Connect again and tick “Test the connection”.`;
      }
      return link.state === 'pending_verification'
        ? `${name} has access but has not used it yet.`
        : `${name} signed in. Ask it to run the ping tool to finish.`;
    default:
      return null;
  }
}

/**
 * Who stands behind a connection that is in use. "provider" is the only answer that counts as the
 * provider being connected: a ping ran, and the sign-in went to one of the provider's own addresses.
 */
export type ConnectionProof = 'provider' | 'other_app' | 'token' | 'simulated' | 'none';

export function connectionProof(
  link: Pick<AgentLink, 'state' | 'pingVerifiedAt' | 'clientName'>,
  connection: Pick<AgentConnection, 'status' | 'verifiedAt' | 'providerConfirmed'> | undefined,
): ConnectionProof {
  if (link.state !== 'verified' && link.state !== 'recently_active') return 'none';
  if (isSimulatedClient(link.clientName)) return 'simulated';
  if (isVerifiedConnection(connection) && !connection?.providerConfirmed) return 'other_app';
  if (!link.pingVerifiedAt) return 'none';
  return isVerifiedConnection(connection) ? 'provider' : 'token';
}
