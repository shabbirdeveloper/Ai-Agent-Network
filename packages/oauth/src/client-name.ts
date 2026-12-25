import { z } from 'zod';

/**
 * A name chosen by the client. Control and formatting characters are removed, because invisible
 * or direction-changing text could disguise the name on the approval page.
 */
export const clientNameSchema = z
  .string()
  .max(1_000)
  .transform((name) =>
    name
      .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
      .trim()
      .slice(0, 80)
      .trim(),
  )
  .pipe(z.string().min(1));
