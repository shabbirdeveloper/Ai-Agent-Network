import type { AgentLink, SecurityEventKind } from '@platform/contracts';
import { nextStep as nextGuidedStep, type FailureAdvice } from '@platform/integration';

export {
  guidedState as museState,
  isPingVerified as isMuseVerified,
  isRealConnection,
} from '@platform/integration';

const ADVICE: FailureAdvice = {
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
export const nextStep = (
  link: Pick<AgentLink, 'state' | 'pingVerifiedAt' | 'lastFailure' | 'scopes'>,
): string | null => nextGuidedStep(link, 'Muse', ADVICE);
