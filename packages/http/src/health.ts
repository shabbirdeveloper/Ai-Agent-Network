import { Router } from 'express';
import type { Logger } from 'pino';

type DependencyStatus = 'ok' | 'unavailable' | 'not_configured';

export interface HealthOptions {
  service: string;
  logger: Logger;
  /** Dependencies by name. Use null for one that is intentionally not configured. */
  dependencies: Readonly<Record<string, (() => Promise<void>) | null>>;
}

const CHECK_TIMEOUT_MS = 3_000;

async function check(run: () => Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('health check timed out'));
    }, CHECK_TIMEOUT_MS);
  });
  try {
    await Promise.race([run(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * /health/live says the process is running. /health/ready says whether its dependencies work.
 * Responses name each dependency's state only; error details go to the log.
 */
export function healthRouter({ service, logger, dependencies }: HealthOptions): Router {
  const router = Router();

  router.get('/health/live', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok', service });
  });

  router.get('/health/ready', async (_req, res) => {
    const checks = Object.fromEntries(
      await Promise.all(
        Object.entries(dependencies).map(
          async ([name, run]): Promise<[string, DependencyStatus]> => {
            if (!run) return [name, 'not_configured'];
            try {
              await check(run);
              return [name, 'ok'];
            } catch (error) {
              logger.warn({ err: error, dependency: name }, 'dependency unavailable');
              return [name, 'unavailable'];
            }
          },
        ),
      ),
    );
    const states = Object.values(checks);
    const status = states.includes('unavailable')
      ? 'not_ready'
      : states.includes('not_configured')
        ? 'degraded'
        : 'ready';
    res
      .status(status === 'not_ready' ? 503 : 200)
      .set('Cache-Control', 'no-store')
      .json({ status, service, checks });
  });

  return router;
}
