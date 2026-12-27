import { DEFAULT_APP_LOGO } from '@platform/config';

/** The browser tab's icon. Another logo is its own icon, and without a logo the icon is neutral. */
export const brandIcon = (appLogo: string | null): string =>
  appLogo === DEFAULT_APP_LOGO ? '/brand/icon.png' : (appLogo ?? '/brand/icon-plain.svg');
