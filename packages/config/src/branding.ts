import { z } from 'zod';

/** The one place the temporary project name appears in code. Override it with APP_NAME. */
export const DEFAULT_APP_NAME = 'AI-Agent-Network';

export const appName = z.string().trim().min(1).max(60).default(DEFAULT_APP_NAME);
