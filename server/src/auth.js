import crypto from 'node:crypto'

const b64 = (buf) => Buffer.from(buf).toString('base64url')

export function createAuth(config, now = () => Date.now()) {
  // Changing the password also signs every browser out.
  const key = crypto.createHmac('sha256', config.sessionSecret).update(`session:${config.password}`).digest()
  const sign = (data) => crypto.createHmac('sha256', key).update(data).digest()
  const digest = (s) => crypto.createHmac('sha256', key).update(`password:${s}`).digest()
  const expected = digest(config.password)

  /** Constant time, whatever the length of the guess. */
  function checkPassword(guess) {
    if (typeof guess !== 'string') return false
    return crypto.timingSafeEqual(digest(guess), expected)
  }

  function issueToken() {
    const expiresAt = now() + config.sessionDays * 24 * 60 * 60 * 1000
    const body = `v1.${expiresAt}`
    return { token: `${body}.${b64(sign(body))}`, expiresAt }
  }

  function verifyToken(token) {
    if (typeof token !== 'string' || token.length > 200) return false
    const parts = token.split('.')
    if (parts.length !== 3 || parts[0] !== 'v1' || !/^\d{1,16}$/.test(parts[1])) return false
    const given = Buffer.from(parts[2], 'base64url')
    const want = sign(`${parts[0]}.${parts[1]}`)
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return false
    return Number(parts[1]) > now()
  }

  function isSignedIn(req) {
    const header = req.get('authorization') || ''
    return header.startsWith('Bearer ') && verifyToken(header.slice(7).trim())
  }

  function requireAuth(req, res, next) {
    if (isSignedIn(req)) return next()
    res.status(401).json({ error: 'Please sign in first.' })
  }

  // Failed sign-ins, counted in memory: per address, and overall as a backstop against
  // many addresses guessing at once.
  const perIp = new Map()
  let global = { count: 0, resetAt: 0 }
  const { windowMs, maxPerIp, maxGlobal } = config.login

  function limiter(ip) {
    const t = now()
    if (global.resetAt <= t) global = { count: 0, resetAt: t + windowMs }
    let entry = perIp.get(ip)
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs }
    }
    const blockedUntil = entry.count >= maxPerIp ? entry.resetAt : global.count >= maxGlobal ? global.resetAt : 0
    return {
      retryAfter: blockedUntil ? Math.max(1, Math.ceil((blockedUntil - t) / 1000)) : 0,
      fail() {
        entry.count += 1
        global.count += 1
        if (perIp.size > 5000) {
          for (const [k, v] of perIp) if (v.resetAt <= t) perIp.delete(k)
          if (perIp.size > 5000) perIp.clear()
        }
        perIp.set(ip, entry)
      },
    }
  }

  return { checkPassword, issueToken, verifyToken, isSignedIn, requireAuth, limiter }
}

/** Cloudflare's header first, then whatever the proxy chain says. */
export function clientIp(req) {
  const cf = req.get('cf-connecting-ip')
  if (cf && cf.length <= 64 && /^[0-9a-fA-F:.]+$/.test(cf)) return cf
  return req.ip || req.socket?.remoteAddress || 'unknown'
}
