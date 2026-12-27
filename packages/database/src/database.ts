import pg from 'pg';

export interface Queryable {
  // Row describes what the caller expects back, as in pg's own types.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
  query<Row extends object>(text: string, values?: unknown[]): Promise<{ rows: Row[] }>;
}

export interface Database {
  /** Runs work in one transaction. It commits on success and rolls back when work throws. */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

export interface PostgresOptions {
  connectionString: string;
  /** Require a verified TLS connection. Turn off only for a local database. */
  tls: boolean;
  caCertificate?: string | undefined;
  maxConnections?: number;
  onIdleError?: (error: Error) => void;
}

const STATEMENT_TIMEOUT = '5s';

export function createPostgresDatabase(options: PostgresOptions): Database {
  // pg lets sslmode in the URL override the ssl option, which could silently weaken TLS.
  const url = new URL(options.connectionString);
  for (const key of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert']) {
    url.searchParams.delete(key);
  }

  const pool = new pg.Pool({
    connectionString: url.toString(),
    ssl: options.tls
      ? { rejectUnauthorized: true, ...(options.caCertificate && { ca: options.caCertificate }) }
      : false,
    max: options.maxConnections ?? 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  pool.on('error', (error) => options.onIdleError?.(error));

  return {
    async transaction(work) {
      const client = await pool.connect();
      let failure: Error | undefined;
      try {
        // One message instead of two: every trip to a hosted database adds to each request.
        await client.query(`begin; set local statement_timeout = '${STATEMENT_TIMEOUT}'`);
        const result = await work({
          query: async (text, values) => ({
            rows: (await client.query(text, values)).rows as never,
          }),
        });
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch((rollbackError: unknown) => {
          // The connection state is unknown, so make the pool discard it.
          failure = rollbackError instanceof Error ? rollbackError : new Error('rollback failed');
        });
        throw error;
      } finally {
        client.release(failure);
      }
    },
    async ping() {
      await pool.query('select 1');
    },
    close: () => pool.end(),
  };
}
