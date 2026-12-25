import pg from 'pg'

export function createPool(databaseUrl) {
  return new pg.Pool({ connectionString: databaseUrl, max: 5, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 })
}

// Append only. Each entry runs once, in order, inside a transaction.
const migrations = [
  {
    name: '001_recipes',
    sql: `
      create table recipes (
        id bigint generated always as identity primary key,
        slug text not null unique,
        title text not null,
        category text not null default '',
        description text not null default '',
        servings text not null default '',
        prep_minutes integer,
        cook_minutes integer,
        ingredients jsonb not null default '[]',
        steps jsonb not null default '[]',
        notes text not null default '',
        published boolean not null default true,
        search_text text not null default '',
        photo bytea,
        photo_type text,
        photo_hash text,
        thumb bytea,
        thumb_type text,
        thumb_hash text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create index recipes_photo_hash on recipes (photo_hash) where photo_hash is not null;
      create index recipes_thumb_hash on recipes (thumb_hash) where thumb_hash is not null;
    `,
  },
]

/** Idempotent: safe to run on every start. A Postgres advisory lock keeps two starters from racing. */
export async function migrate(pool) {
  const client = await pool.connect()
  try {
    await client.query('select pg_advisory_lock(7203119)')
    await client.query(
      'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
    )
    const { rows } = await client.query('select name from schema_migrations')
    const done = new Set(rows.map((r) => r.name))
    for (const m of migrations) {
      if (done.has(m.name)) continue
      try {
        await client.query('begin')
        await client.query(m.sql)
        await client.query('insert into schema_migrations (name) values ($1)', [m.name])
        await client.query('commit')
      } catch (err) {
        await client.query('rollback')
        throw err
      }
    }
  } finally {
    await client.query('select pg_advisory_unlock(7203119)').catch(() => {})
    client.release()
  }
}
