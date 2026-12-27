import type { Server } from 'node:http';
import type { Express } from 'express';
import type { Logger } from 'pino';

export interface StartOptions {
  app: Express;
  host: string;
  port: number;
  logger: Logger;
  /** Runs first, to end requests that would otherwise stay open. */
  onStopping?: () => void;
  onShutdown: () => Promise<void>;
}

const SHUTDOWN_DEADLINE_MS = 10_000;

/** Starts listening and closes cleanly on SIGINT or SIGTERM. */
export function startServer({
  app,
  host,
  port,
  logger,
  onStopping,
  onShutdown,
}: StartOptions): Server {
  const server = app.listen(port, host, (error) => {
    if (error) {
      logger.fatal({ err: error }, 'could not start listening');
      process.exit(1);
    }
    logger.info({ host, port }, 'listening');
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;

  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => {
      logger.error('shutdown deadline reached');
      process.exit(1);
    }, SHUTDOWN_DEADLINE_MS).unref();

    onStopping?.();
    server.close(() => {
      onShutdown().then(
        () => process.exit(0),
        (error: unknown) => {
          logger.error({ err: error }, 'shutdown failed');
          process.exit(1);
        },
      );
    });
    server.closeIdleConnections();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return server;
}
