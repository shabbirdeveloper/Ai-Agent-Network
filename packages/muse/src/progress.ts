import {
  isSimulatedClient,
  type AgentLink,
  type LinkState,
  type SecurityEventKind,
} from '@platform/contracts';

/**
 * The state of a guided connection. Access that was only signed in with counts as waiting: it is
 * verified once ping has run with access that is still live.
 */
export function museState(link: Pick<AgentLink, 'state' | 'pingVerifiedAt'>): LinkState {
  const used = link.state === 'verified' || link.state === 'recently_active';
  return used && !link.pingVerifiedAt ? 'pending_verification' : link.state;
}

export const isMuseVerified = (link: Pick<AgentLink, 'state' | 'pingVerifiedAt'>): boolean =>
  ['verified', 'recently_active'].includes(museState(link));

/** Verified, and not by one of our own test clients. */
export const isRealConnection = (
  link: Pick<AgentLink, 'state' | 'pingVerifiedAt' | 'clientName'>,
): boolean => isMuseVerified(link) && !isSimulatedClient(link.clientName);

const ADVICE: Readonly<Record<SecurityEventKind, string>> = {
  bad_secret: 'The token was not copied completely. Replace it and enter the new one in Muse.',
  credential_expired: 'The token has run out. Replace it and enter the new one in Muse.',
  credential_revoked: 'Muse still uses a token that was ended. Enter the current one in Muse.',
  wrong_audience:
    'The sign-in was for another server address. Remove the connector and add it again.',
  code_reuse: 'A sign-in code was used twice, so the connection was ended. Connect again.',
  refresh_reuse: 'An old sign-in was used again, so the connection was ended. Connect again.',
  tool_not_permitted: 'Muse tried a tool that you have not allowed.',
  rate_limited: 'Muse called too often and has to wait a minute.',
};

/** What a person can do about a recorded failure. */
export const failureAdvice = (kind: SecurityEventKind): string => ADVICE[kind];

/** What a person can do in each state, or null when nothing is needed. */
export function nextStep(
  link: Pick<AgentLink, 'state' | 'pingVerifiedAt' | 'lastFailure' | 'scopes'>,
): string | null {
  switch (museState(link)) {
    case 'authentication_failed':
      return link.lastFailure ? failureAdvice(link.lastFailure.kind) : 'Connect again.';
    case 'expired':
      return 'Its access has run out. Connect it again below.';
    case 'revoked':
      return 'Its access was ended. Connect it again below if you want to use it.';
    case 'pending_verification':
      if (!link.scopes.includes('mcp:ping')) {
        return 'Muse may not run the ping tool, so the connection cannot be verified. Connect again and tick “Test the connection”.';
      }
      return link.state === 'pending_verification'
        ? 'Muse has access but has not used it yet.'
        : 'Muse signed in. Ask it to run the ping tool to finish.';
    default:
      return null;
  }
}
