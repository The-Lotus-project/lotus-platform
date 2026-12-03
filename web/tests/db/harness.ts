/**
 * Database test harness.
 *
 * Builds a throwaway database on a local Postgres 15+ from:
 *   supabase/tests/fixtures/00_supabase_stub.sql      (roles, auth.uid(), storage)
 *   supabase/tests/fixtures/01_base_schema_standin.sql (stand-in for the original LOTUS schema)
 *   supabase/migrations/*.sql                          (in file-name order)
 * and runs queries as a signed-in member exactly like the Data API does:
 * `set role authenticated` plus the JWT claims in `request.jwt.claims`.
 *
 * Set LOTUS_TEST_PG_URL to a superuser connection string, e.g.
 *   LOTUS_TEST_PG_URL=postgres://postgres@localhost:54329/postgres npm run test:db
 * Without it the database tests are skipped (and say so).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Client, Pool, type QueryResult } from 'pg';

export const PG_URL = process.env.LOTUS_TEST_PG_URL ?? '';
const ROOT = path.resolve(__dirname, '../..');

export interface Db {
  pool: Pool;
  /** Runs SQL as the database owner (like the Supabase SQL editor). */
  admin: (sql: string, params?: unknown[]) => Promise<QueryResult>;
  /** Runs SQL as a signed-in member (uid) or as a visitor (null). */
  as: (uid: string | null, sql: string, params?: unknown[]) => Promise<QueryResult>;
  /** Creates a confirmed member through auth.users (the sign-up trigger makes the profile). */
  member: (name: string) => Promise<string>;
  migrationsApplied: string[];
  close: () => Promise<void>;
}

function dbUrl(base: string, name: string) {
  const u = new URL(base);
  u.pathname = `/${name}`;
  return u.toString();
}

/** The fresh-project base schema. Existing projects already have these tables and skip it. */
export const BASE_MIGRATION = '20261130000000_base_schema.sql';

/**
 * How the database is built before the upgrade migrations run:
 *  - 'existing':   the stand-in for the original LOTUS schema (an existing Supabase project);
 *  - 'production': the real production schema as exported on 2 Dec 2026 (fixtures/02_production_schema.sql);
 *  - 'fresh':      supabase/migrations/20261130000000_base_schema.sql (a new, empty Supabase project).
 * Either way the first two entries are the stub and the base, then the upgrade migrations in order.
 */
export type Setup = 'existing' | 'production' | 'fresh';

export function sqlFiles(setup: Setup = 'existing'): string[] {
  const fx = (f: string) => path.join(ROOT, 'supabase/tests/fixtures', f);
  const migDir = path.join(ROOT, 'supabase/migrations');
  const base =
    setup === 'fresh'
      ? path.join(migDir, BASE_MIGRATION)
      : setup === 'production'
        ? fx('02_production_schema.sql')
        : fx('01_base_schema_standin.sql');
  const migrations = readdirSync(migDir)
    .filter((f) => f.endsWith('.sql') && f !== BASE_MIGRATION)
    .sort()
    .map((f) => path.join(migDir, f));
  return [fx('00_supabase_stub.sql'), base, ...migrations];
}

export async function createDb(label: string, setup: Setup = 'existing'): Promise<Db> {
  const name = `lotus_${label}_${setup}_${process.pid}`;
  const root = new Client({ connectionString: PG_URL });
  await root.connect();
  await root.query(`drop database if exists ${name} with (force)`);
  await root.query(`create database ${name}`);
  await root.end();

  const pool = new Pool({ connectionString: dbUrl(PG_URL, name), max: 4 });
  const files = sqlFiles(setup);
  const applied: string[] = [];
  for (const f of files) {
    await pool.query(readFileSync(f, 'utf8'));
    applied.push(path.basename(f));
  }

  const admin = (sql: string, params?: unknown[]) => pool.query(sql, params as unknown[]);

  const as = async (uid: string | null, sql: string, params?: unknown[]) => {
    const c = await pool.connect();
    try {
      await c.query('begin');
      if (uid) {
        await c.query('set local role authenticated');
        await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
      } else {
        await c.query('set local role anon');
      }
      const r = await c.query(sql, params as unknown[]);
      await c.query('commit');
      return r;
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
  };

  const member = async (handle: string) => {
    const r = await admin(
      `insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2) returning id`,
      [`${handle}@example.test`, JSON.stringify({ full_name: handle[0].toUpperCase() + handle.slice(1), address: `${handle} street, Mayapur, India`, hometown: 'Mayapur' })],
    );
    return r.rows[0].id as string;
  };

  return {
    pool,
    admin,
    as,
    member,
    migrationsApplied: applied,
    close: async () => {
      await pool.end();
      const r = new Client({ connectionString: PG_URL });
      await r.connect();
      await r.query(`drop database if exists ${name} with (force)`);
      await r.end();
    },
  };
}

/** Resolves to the Postgres error code a query fails with (or 'ok'). */
export async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
}

/** Simulates a finished upload: a storage object in a bucket, and its public URL. */
export async function uploaded(db: Db, bucket: string, name: string): Promise<string> {
  await db.admin(`insert into storage.objects (bucket_id, name) values ($1, $2) on conflict do nothing`, [bucket, name]);
  return `https://lotus-test.supabase.co/storage/v1/object/public/${bucket}/${name}`;
}
