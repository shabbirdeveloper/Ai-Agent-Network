import {
  RECENT_ACTIVITY_MINUTES,
  type LinkState,
  type SecurityEventKind,
  type ToolActivity,
} from '@platform/contracts';

/** How often an open page reloads its data. */
export const REFRESH_SECONDS = 15;

interface StateLabel {
  label: string;
  variant: 'neutral' | 'open' | 'live';
  meaning: string;
}

/** Every state describes something that was recorded. None of them says an agent is online now. */
export const STATE_LABELS: Readonly<Record<LinkState, StateLabel>> = {
  registered: {
    label: 'Registered',
    variant: 'neutral',
    meaning: 'It has no access yet. Connect it or create a credential.',
  },
  pending_verification: {
    label: 'Pending verification',
    variant: 'open',
    meaning: 'It has access but has never used it.',
  },
  verified: {
    label: 'Verified',
    variant: 'live',
    meaning: 'Its access was accepted. That does not mean it is online now.',
  },
  recently_active: {
    label: 'Recently active',
    variant: 'live',
    meaning: `It completed a tool call in the last ${RECENT_ACTIVITY_MINUTES} minutes.`,
  },
  authentication_failed: {
    label: 'Authentication failed',
    variant: 'open',
    meaning: 'Its latest attempt to sign in was refused.',
  },
  expired: {
    label: 'Expired',
    variant: 'open',
    meaning: 'Its access has run out. Connect it again.',
  },
  revoked: { label: 'Revoked', variant: 'neutral', meaning: 'Its access was taken away.' },
};

export const EVENT_LABELS: Readonly<Record<SecurityEventKind, string>> = {
  bad_secret: 'Wrong secret for a known credential',
  credential_expired: 'Expired credential used',
  credential_revoked: 'Revoked credential used',
  wrong_audience: 'Token meant for another server',
  code_reuse: 'Sign-in code used twice',
  refresh_reuse: 'Old refresh token used again',
  tool_not_permitted: 'Tool called without permission',
  rate_limited: 'Too many calls',
};

export const OUTCOME_LABELS: Readonly<
  Record<ToolActivity['outcome'], { label: string; variant: 'neutral' | 'open' | 'live' }>
> = {
  succeeded: { label: 'Succeeded', variant: 'live' },
  failed: { label: 'Failed', variant: 'open' },
  running: { label: 'Not finished', variant: 'neutral' },
};
