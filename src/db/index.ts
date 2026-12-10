import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env['SQL_HOST'] || process.env['DATABASE_URL']);
}

function resolveSslConfig(connectionString: string): PoolConfig['ssl'] {
  const mode = (process.env['PGSSLMODE'] || '').trim().toLowerCase();
  if (mode === 'disable') return false;
  if (process.env['PGSSLROOTCERT']) {
    return { rejectUnauthorized: true, ca: process.env['PGSSLROOTCERT'] };
  }

  try {
    const parsed = new URL(connectionString);
    const sslParam = parsed.searchParams.get('sslmode')?.toLowerCase();
    if (sslParam === 'disable') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      (host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.endsWith('.railway.internal')) &&
      sslParam !== 'require' &&
      mode !== 'require'
    ) {
      return false;
    }
  } catch {
    // Fall back to TLS with managed cloud certs
  }

  return { rejectUnauthorized: false };
}

function buildPoolConfig(): PoolConfig {
  const sqlHost = process.env['SQL_HOST'];
  const databaseUrl = process.env['DATABASE_URL'];

  if (sqlHost) {
    return {
      host: sqlHost,
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    };
  }

  if (databaseUrl) {
    return {
      connectionString: databaseUrl,
      ssl: resolveSslConfig(databaseUrl),
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    };
  }

  return {
    host: 'localhost',
    user: 'postgres',
    database: 'robo_baby_ai',
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  };
}

function createMockPool(): Pool {
  return {
    query: async () => ({ rows: [] }),
    connect: async () => ({
      query: async () => ({ rows: [] }),
      release: () => {},
    }),
    end: async () => {},
  } as unknown as Pool;
}

function createMockDrizzle(): NodePgDatabase<typeof schema> {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: unknown }) => d?.data ?? {},
    update: async (d: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };
  return new Proxy({} as NodePgDatabase<typeof schema>, {
    get: (_target, prop) =>
      prop === 'query' ? new Proxy({}, { get: () => noOp }) : async () => [],
  });
}

export const createPool = (): Pool => {
  if (!isDatabaseConfigured()) {
    return createMockPool();
  }
  if (!global._postgresPool) {
    try {
      global._postgresPool = new Pool(buildPoolConfig());
      global._postgresPool.on('error', (err) => {
        console.error('Unexpected error on idle PostgreSQL pool client:', err);
      });
    } catch {
      console.warn('[AI Studio] Database pool initialization failed — using mock');
      return createMockPool();
    }
  }
  return global._postgresPool;
};

export const pool = createPool();

let dbInstance: NodePgDatabase<typeof schema>;
try {
  if (!isDatabaseConfigured()) {
    console.warn('[AI Studio] Database not configured — using in-memory mock');
    dbInstance = createMockDrizzle();
  } else {
    dbInstance = drizzle(pool, { schema });
  }
} catch {
  console.warn('[AI Studio] Database not connected — using mock');
  dbInstance = createMockDrizzle();
}
export const db = dbInstance;

export function getDatabaseConnectionMode():
  | 'cloudsql_unix_socket'
  | 'database_url'
  | 'in_memory_mock' {
  if (process.env['SQL_HOST']) return 'cloudsql_unix_socket';
  if (process.env['DATABASE_URL']) return 'database_url';
  return 'in_memory_mock';
}

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  latencyMs: number;
  mode: string;
  error?: string;
}> {
  const started = Date.now();
  const mode = getDatabaseConnectionMode();
  if (!isDatabaseConfigured()) {
    return {
      connected: true,
      latencyMs: Date.now() - started,
      mode,
    };
  }
  try {
    await pool.query('SELECT 1');
    return {
      connected: true,
      latencyMs: Date.now() - started,
      mode,
    };
  } catch (err) {
    return {
      connected: false,
      latencyMs: Date.now() - started,
      mode,
      error: err instanceof Error ? err.message : 'Database connection check failed',
    };
  }
}

export async function closePool(): Promise<void> {
  if (global._postgresPool) {
    await global._postgresPool.end();
    global._postgresPool = undefined;
  }
}
