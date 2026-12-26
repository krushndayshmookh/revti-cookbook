import crypto from 'node:crypto'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')

/** Reads settings from the environment. Throws with a readable list when production settings are missing. */
export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production'
  const errors = []
  let password = env.COOKBOOK_PASSWORD || ''
  let sessionSecret = env.SESSION_SECRET || ''

  if (!env.DATABASE_URL) errors.push('DATABASE_URL is required')
  if (production) {
    if (password.length < 8) errors.push('COOKBOOK_PASSWORD is required in production (8 or more characters)')
    if (sessionSecret.length < 32) errors.push('SESSION_SECRET is required in production (32 or more characters)')
  } else {
    if (!password) password = 'cookbook-dev'
    if (!sessionSecret) sessionSecret = crypto.randomBytes(32).toString('hex')
  }
  if (errors.length) throw new Error(`Configuration problem:\n  - ${errors.join('\n  - ')}`)

  return {
    production,
    port: Number(env.PORT) || 3000,
    host: env.HOST || '0.0.0.0',
    databaseUrl: env.DATABASE_URL,
    password,
    sessionSecret,
    // Optional: sign-in through the central login server (auth.dayshmookh.work).
    central: {
      APP_URL: env.APP_URL,
      OIDC_ISSUER: env.OIDC_ISSUER,
      OIDC_CLIENT_ID: env.OIDC_CLIENT_ID,
      OIDC_CLIENT_SECRET: env.OIDC_CLIENT_SECRET,
    },
    // Used for absolute links in link previews. Falls back to the request host.
    publicUrl: (env.PUBLIC_URL || '').replace(/\/+$/, ''),
    webDist: env.WEB_DIST || path.join(root, 'web/dist'),
    seedDir: env.SEED_DIR || path.join(root, 'data/recipes'),
    sessionDays: 90,
    login: { windowMs: 15 * 60 * 1000, maxPerIp: 8, maxGlobal: 60 },
  }
}
