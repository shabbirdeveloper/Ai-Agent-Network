import { z } from 'zod';

/** The one place the temporary project name appears in code. Override it with APP_NAME. */
export const DEFAULT_APP_NAME = 'AI-Agent-Network';

export const appName = z.string().trim().min(1).max(60).default(DEFAULT_APP_NAME);

/** The product's logo, served from apps/web/public/brand. Override it with APP_LOGO. */
export const DEFAULT_APP_LOGO = '/brand/logo.webp';

/** An image in the web app's brand folder, or "none" to show the name's first letter instead. */
export const appLogo = z
  .string()
  .trim()
  .regex(/^(none|\/brand\/[\w-][\w.-]*\.(avif|png|svg|webp))$/, {
    error: 'must be "none" or an image path such as /brand/logo.webp',
  })
  .default(DEFAULT_APP_LOGO)
  .transform((logo) => (logo === 'none' ? null : logo));
