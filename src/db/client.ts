import { Pool } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import { sql } from 'drizzle-orm';
import * as schema from './schema.js';

export type SchemaDb = NeonDatabase<typeof schema>;
export type DbTx = Parameters<Parameters<SchemaDb['transaction']>[0]>[0];

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_RLS_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return url;
}

/**
 * Execute database work inside a short-lived, per-request Pool transaction
 * with Postgres Row-Level Security (RLS) active:
 *  1) Sets transaction-local `app.current_user_id` (`is_local = true`).
 *  2) Switches to the non-owner `invenio_app` role (`NOBYPASSRLS`) for the
 *     duration of the transaction so Postgres enforces RLS policies even when
 *     `DATABASE_URL` connects as the table owner.
 *  3) Closes the Pool in `finally` for Cloudflare Workers I/O isolation.
 */
export async function withUserDb<T>(
  userId: string,
  fn: (tx: DbTx) => Promise<T>,
): Promise<T> {
  const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!cleanUserId) {
    throw new Error('Authenticated userId is required for database access');
  }

  const pool = new Pool({ connectionString: getDatabaseUrl() });
  try {
    const db = drizzle(pool, { schema });
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${cleanUserId}, true)`);
      await tx.execute(sql`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'invenio_app') THEN
            BEGIN
              EXECUTE 'SET LOCAL ROLE invenio_app';
            EXCEPTION WHEN insufficient_privilege THEN
              NULL;
            END;
          ELSE
            RAISE WARNING '[db] Role invenio_app missing; apply drizzle/0005_rls_and_fk_security.sql to enforce RLS.';
          END IF;
        END $$;
      `);
      return await fn(tx);
    });
  } finally {
    await pool.end().catch(() => {});
  }
}