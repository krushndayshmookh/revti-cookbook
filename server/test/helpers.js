import path from 'node:path'
import { createApp } from '../src/app.js'
import { createPool, migrate } from '../src/db.js'

export const PASSWORD = 'test-password-123'

const url = process.env.TEST_DATABASE_URL
if (!url) {
  throw new Error('TEST_DATABASE_URL is not set. Run scripts/test.sh, which starts a throwaway Postgres for the tests.')
}

export function testConfig(overrides = {}) {
  return {
    production: false,
    port: 0,
    host: '127.0.0.1',
    databaseUrl: url,
    password: PASSWORD,
    sessionSecret: 'x'.repeat(40),
    publicUrl: 'https://cookbook.example',
    central: {},
    webDist: path.join(import.meta.dirname, 'no-such-dist'),
    seedDir: path.resolve(import.meta.dirname, '../../data/recipes'),
    sessionDays: 90,
    login: { windowMs: 60_000, maxPerIp: 1000, maxGlobal: 10_000 },
    ...overrides,
  }
}

/** Starts the app on a free port against an emptied test database. */
export async function startServer(overrides = {}, { reset = true } = {}) {
  const config = testConfig(overrides)
  const pool = createPool(url)
  if (reset) await pool.query('drop table if exists recipes, schema_migrations')
  await migrate(pool)
  const { app, store } = createApp({ pool, config, log: { error() {}, warn() {}, info() {} } })
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const base = `http://127.0.0.1:${server.address().port}`

  const call = async (method, p, { token, json, body, headers = {} } = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : body,
    })
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {}
    return { status: res.status, headers: res.headers, text, data }
  }

  return {
    base,
    config,
    pool,
    store,
    call,
    async login() {
      const r = await call('POST', '/api/login', { json: { password: PASSWORD } })
      return r.data.token
    },
    async close() {
      await new Promise((resolve) => server.close(resolve))
      await pool.end()
    },
  }
}

// Smallest valid files of each kind (only the leading bytes matter to the server).
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from('JFIF\0'), Buffer.alloc(32)])
export const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(16)])
